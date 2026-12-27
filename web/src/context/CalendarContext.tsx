"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { type AcademicDate, datesFor } from "~/app/utils/academicDates";
import { fetchAcademicDates } from "~/app/utils/api/academicDates";
import {
  fetchCampusSessions,
  fetchSessions,
  saveGoing,
  syncGoogle,
} from "~/app/utils/api/calendar";
import { ApiError } from "~/app/utils/api/api";
import { campusNow } from "~/app/utils/clock";
import { addDays, dayKey, fromKey } from "~/app/utils/days";
import {
  type Change,
  endOf,
  isSignUp,
  saidYes,
  keyOf,
  type Session,
  withChange,
  startOf,
} from "~/app/utils/session";
import { openOf } from "~/app/utils/open";
import { useNewDay } from "~/app/hooks/useNow";
import { useOpen } from "~/app/hooks/useOpen";
import { useAuth } from "./AuthContext";
import { useGcalEvents } from "./GCalEventsContext";
import { useSchedule } from "./ScheduleContext";
import { useToast } from "./ToastContext";

type Range = { sessions?: Session[]; failed?: boolean };
/** A session to change, and how. Leave out `every` to change this date only. */
export type Step = {
  session: Session;
  going: boolean;
  every?: boolean;
  /** The person was told that the host will see their name. Without it, going to an event with a guest list opens it. */
  guest_list?: true;
  /** All spots are taken, so signing up is for the waitlist. */
  isFull?: boolean;
};

type CalendarContextType = {
  ranges: Record<string, Range>;
  load: (start: string, end: string) => Promise<void>;
  /** Changes what the person goes to: at once on the screen, then on the server. */
  go: (...steps: Step[]) => Promise<void>;
  /** Loads what is shown again, after events themselves changed. */
  refresh: () => void;
  /** Another number after every change, for what else has to be read again. */
  version: number;
  /** The day in view, YYYY-MM-DD, empty before the first render in the browser. */
  day: string;
  goTo: (day: Date) => void;
  /** The one that is open in the panel, with the latest answer about it. */
  selected?: Session;
  /** The course or club that is open. */
  host?: number;
  /** Says which course or club is open, once its page knows. */
  setHost: (id: number | undefined) => void;
  /** The keys of what is pointed at in a list. */
  pointed: string[];
  /** Breaks, deadlines and finals that matter to the person. */
  academicDates: AcademicDate[];
  /** They are on their way, and with them the height of what is above a day. */
  isWaitingForDates: boolean;
  /** Highlights these on the calendar, or nothing. */
  point: (...sessions: Session[]) => void;
};

const CalendarContext = createContext<CalendarContextType | null>(null);

const SYNC_AFTER = 1500;
/** An earlier sync that a deploy cut off is given up by then. */
const SYNC_AGAIN = 130_000;

const toChange = ({ session, going, every, guest_list }: Step): Change => ({
  event_id: session.event_id,
  ...(session.key && { key: session.key }),
  going,
  ...(!every && { day: session.day }),
  ...(guest_list && { guest_list }),
});

const apply = (sessions: Session[], steps: Step[]) =>
  steps.reduce((all, step) => {
    // An event that is only for people with the link gets on the calendar when they go.
    const isThere = all.some((session) => keyOf(session) === keyOf(step.session));
    const withIt = isThere || !step.going ? all : all.concat(step.session);
    return withChange(withIt, step.session, toChange(step), step.isFull);
  }, sessions);

/** What the API says no to for a reason that trying again does not change. */
function reasonOf(error: unknown) {
  const said = error instanceof ApiError && error.status === 409 ? error.answer?.error : undefined;
  if (said?.includes("closed")) return "Sign-ups for this event are closed";
  if (said?.includes("one date")) return "You can only sign up for one date at a time";
}

/** The calendar has the day in its address, so that a reload and a bookmark keep it. */
function dayInAddress() {
  const { pathname, search } = window.location;
  const day = pathname === "/" ? new URLSearchParams(search).get("day") : null;
  return day && /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)) ? day : undefined;
}

const mapSessions = (
  ranges: Record<string, Range>,
  change: (sessions: Session[]) => Session[],
): Record<string, Range> =>
  Object.fromEntries(
    Object.entries(ranges).map(([key, range]) => [
      key,
      range.sessions ? { sessions: change(range.sessions) } : range,
    ]),
  );

export function CalendarProvider({ children }: { children: ReactNode }) {
  const schedule = useSchedule();
  const { courses, clubs, followed, currentScheduleId, chosenId, loading, reloadSchedule } =
    schedule;
  const { isGoogleConnected, gcalEvents } = useGcalEvents();
  const { isSignedIn, signIn } = useAuth();
  const toast = useToast();
  const { open, show } = useOpen();
  const [ranges, setRanges] = useState<Record<string, Range>>({});
  const [day, setDay] = useState("");
  const [host, setHost] = useState<number>();
  const [pointed, setPointed] = useState<string[]>([]);
  // What each range is asked with, until the answer. A change empties it, so that an answer from before it is thrown away.
  const requests = useRef<Record<string, { about: string }>>({});
  const saving = useRef(Promise.resolve());
  const lastSave = useRef(0);
  const [saves, setSaves] = useState(0);
  const [allDates, setAllDates] = useState<AcademicDate[]>();
  const academicDates = useMemo(() => datesFor(courses, allDates ?? []), [courses, allDates]);
  const hasSchedule = isSignedIn && !loading && !!currentScheduleId;
  // A course that is open but not followed shows its sections too.
  const isVisited = isSignedIn && !loading && host !== undefined && !followed.has(host);
  const visited = isVisited ? host : undefined;

  const refresh = useCallback(() => setSaves((n) => n + 1), []);

  useEffect(() => {
    setDay(dayInAddress() ?? dayKey(campusNow()));
  }, []);

  // Someone who was looking at today still is. What a list shows from today on is loaded anew.
  useNewDay((today, before) => {
    setDay((shown) => (shown === before ? today : shown));
    refresh();
  });

  // The calendar is complete without them.
  useEffect(() => {
    if (!isSignedIn) return;
    fetchAcademicDates()
      .then(setAllDates)
      .catch((error) => {
        console.error("Failed to load the academic calendar", error);
        setAllDates([]);
      });
  }, [isSignedIn]);

  // Another schedule has other answers.
  useEffect(() => {
    setRanges({});
  }, [chosenId]);

  // Every change gives a new `load`, which every open list and calendar then calls.
  const load = useCallback(
    async (start: string, end: string) => {
      const key = `${start}/${end}`;
      const about = [isSignedIn, chosenId, schedule.version, saves, visited].join();
      // The calendar, the day beside it and a page can want the same days.
      if (requests.current[key]?.about === about) return;
      const request = (requests.current[key] = { about });
      let range: Range;
      try {
        // A day more on both sides, for people who are not on Pittsburgh's clock.
        const [from, to] = [addDays(fromKey(start), -1), addDays(fromKey(end), 1)];
        const days = { start: dayKey(from), end: dayKey(to) };
        range = {
          sessions: isSignedIn
            ? await fetchSessions({ schedule_id: chosenId, ...days, course_id: visited })
            : await fetchCampusSessions(days),
        };
      } catch (error) {
        console.error("Failed to load the calendar", key, error);
        range = { failed: true };
      }
      if (requests.current[key] !== request) return;
      delete requests.current[key];
      // Without a connection, what is there already stays.
      setRanges((prev) => ({
        ...prev,
        [key]: range.failed && prev[key]?.sessions ? prev[key] : range,
      }));
    },
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- a change of any of them asks again
    [isSignedIn, chosenId, schedule.version, saves, visited],
  );

  useEffect(() => {
    if (!isGoogleConnected || !hasSchedule) return;
    let isCurrent = true;
    const sync = async () => {
      try {
        const { is_synced: isSynced } = await syncGoogle();
        if (!isSynced && isCurrent) timer = setTimeout(() => void sync(), SYNC_AGAIN);
      } catch (error) {
        console.error("Failed to sync with Google", error);
        toast({ message: "Couldn't sync to Google Calendar" });
      }
    };
    let timer = setTimeout(() => void sync(), SYNC_AFTER);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [isGoogleConnected, hasSchedule, currentScheduleId, courses, clubs, saves, toast]);

  const go = async (...steps: Step[]) => {
    if (!isSignedIn) return signIn();
    const signUp = steps.find(
      ({ session, going, guest_list }) => going && isSignUp(session) && !guest_list,
    );
    if (signUp) return show(openOf(signUp.session));
    requests.current = {};
    setRanges((prev) => mapSessions(prev, (sessions) => apply(sessions, steps)));
    const mine = ++lastSave.current;
    const save = saving.current.then(() => saveGoing(currentScheduleId, steps.map(toChange)));
    saving.current = save.then(
      () => undefined,
      () => undefined,
    );
    try {
      await save;
    } catch (error) {
      console.error("Failed to save what the person goes to", error);
      const undo = steps.map(({ session }) => ({
        session,
        going: saidYes(session),
        isFull: session.waiting,
        every: session.every,
      }));
      setRanges((prev) => mapSessions(prev, (sessions) => apply(sessions, undo)));
      const reason = reasonOf(error);
      if (reason) {
        toast({ message: reason });
        return refresh();
      }
      toast({
        message: "Couldn't save your change",
        action: { label: "Try again", onClick: () => void go(...steps) },
      });
    }
    const changesSection = steps.some(({ session, every }) => every && session.kind === "class");
    // An answer from before a later change would take that back on the screen.
    if (changesSection) await reloadSchedule();
    else if (mine === lastSave.current) refresh();
  };

  const goTo = useCallback((date: Date) => setDay(dayKey(date)), []);
  const point = useCallback((...sessions: Session[]) => setPointed(sessions.map(keyOf)), []);

  const wanted = open && ("event" in open ? open.event : "id" in open ? open.id : undefined);
  const wantedDay = open && "day" in open ? open.day : undefined;
  const selected = useMemo(() => {
    if (wanted === undefined || open?.kind === "club" || open?.kind === "manage") return undefined;
    if (open?.kind === "own") return gcalEvents.find(({ event_id }) => event_id === wanted);
    for (const { sessions } of Object.values(ranges)) {
      const found = sessions?.find(
        (s) => s.event_id === wanted && (!wantedDay || s.day === wantedDay),
      );
      if (found) return found;
    }
    return undefined;
  }, [open, wanted, wantedDay, ranges, gcalEvents]);

  // What is opened from a list or a link can be in another week. Of an event on another campus it can also be on another day.
  const selectedDay = selected ? dayKey(startOf(selected)) : wantedDay;
  useEffect(() => {
    if (wantedDay && selectedDay) setDay(selectedDay);
  }, [wanted, wantedDay, selectedDay]);

  useEffect(() => {
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [refresh]);

  return (
    <CalendarContext.Provider
      value={{
        ranges,
        load,
        go,
        refresh,
        version: saves,
        day,
        goTo,
        selected,
        host,
        setHost,
        pointed,
        academicDates,
        isWaitingForDates: isSignedIn && !allDates,
        point,
      }}
    >
      {children}
    </CalendarContext.Provider>
  );
}

export function useCalendar() {
  const context = useContext(CalendarContext);
  if (!context) throw new Error("useCalendar must be used within a CalendarProvider");
  return context;
}

const NONE: Session[] = [];

/** What is on from `start` up to `end` (YYYY-MM-DD): everything relevant to the person, and their own Google events. Loads it if needed. Someone who is not signed in gets nothing, or with `isPublic` what is on for everyone. */
export function useSessions(start: string, end: string, { isPublic = false } = {}) {
  const { isSignedIn } = useAuth();
  const { ranges, load } = useCalendar();
  const { gcalEvents } = useGcalEvents();
  const { failed: hasNoSchedule, reloadSchedule } = useSchedule();
  const isLoaded = isSignedIn || isPublic;
  const range = isLoaded ? ranges[`${start}/${end}`] : undefined;

  useEffect(() => {
    if (start && isLoaded) void load(start, end);
  }, [load, start, end, isLoaded]);

  const sessions = useMemo(() => {
    if (!range?.sessions) return NONE;
    const [from, to] = [fromKey(start), fromKey(end)];
    return [...range.sessions, ...gcalEvents].filter(
      (session) => startOf(session) < to && (endOf(session) > from || startOf(session) >= from),
    );
  }, [range, gcalEvents, start, end]);

  return {
    sessions,
    loading: isLoaded && !range && !hasNoSchedule,
    failed: hasNoSchedule || !!range?.failed,
    retry: () => void (hasNoSchedule ? reloadSchedule() : load(start, end)),
  };
}

/** The course or club of this panel or page, whose events the calendar then all shows. */
export function useOpenHost(id: number | undefined) {
  const { setHost } = useCalendar();
  useEffect(() => {
    setHost(id);
    return () => setHost(undefined);
  }, [setHost, id]);
}
