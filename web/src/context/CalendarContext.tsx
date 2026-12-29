"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { changed, copy, outdated, propose, type Source } from "~/app/data/store";
import { useAcademicDates } from "~/app/data/useAcademicDates";
import { useKeys, useUnder } from "~/app/data/useData";
import { joined, weeksFor, weeksOf, type Whose, within } from "~/app/data/weeks";
import { type AcademicDate, datesFor } from "~/app/utils/academicDates";
import { saveGoing, syncGoogle } from "~/app/utils/api/calendar";
import { formatDay } from "~/app/utils/calendarUtils";
import { ApiError } from "~/app/utils/api/api";
import { campusNow } from "~/app/utils/clock";
import { dayKey, fromKey } from "~/app/utils/days";
import {
  type Change,
  isSignUp,
  keyOf,
  type Session,
  withChange,
  startOf,
  titleOf,
} from "~/app/utils/session";
import { openOf } from "~/app/utils/open";
import { rememberGo } from "~/app/utils/wanted";
import type { Answers } from "~/app/utils/types";
import { useNewDay } from "~/app/hooks/useNow";
import { useOpen } from "~/app/hooks/useOpen";
import { useAuth } from "./AuthContext";
import { useGoogle, useOwnEvents } from "./GoogleContext";
import { SCHEDULE, useSchedule } from "./ScheduleContext";
import { useToast } from "./ToastContext";

/** A session to change, and how. Leave out `every` to change this date only. */
type Step = {
  session: Session;
  going: boolean;
  every?: boolean;
  /** The person was told that the host will see their name. Without it, going to an event with a guest list opens it. */
  guest_list?: true;
  /** To the questions of the host. */
  answers?: Answers;
  /** The key of someone who scanned the code at the door. */
  door?: string;
  /** All spots are taken, so signing up is for the waitlist. */
  isFull?: boolean;
};

type OpenHost = { id?: number; isCourse: boolean };
const NO_HOST: OpenHost = { isCourse: false };

type CalendarContextType = {
  /** Where their weeks are in the store, and how they are loaded. */
  weeks: { prefix: string; source: Source };
  /** All of them that are there, of one semester. */
  known: Session[];
  /** Changes what the person goes to: at once on the screen, then on the server. */
  go: (...steps: Step[]) => Promise<void>;
  /** Loads what is shown again, after events themselves changed. */
  refresh: () => void;
  /** The day in view, YYYY-MM-DD, empty before the first render in the browser. */
  day: string;
  goTo: (day: Date) => void;
  /** The one that is open in the panel, with the latest answer about it. */
  selected?: Session;
  /** The course or club that is open. */
  host?: number;
  /** Says which course or club is open, once its page knows. */
  setHost: (host: OpenHost) => void;
  /** Breaks, deadlines and finals that matter to the person. */
  academicDates: AcademicDate[];
  /** They are on their way, and with them the height of what is above a day. */
  isWaitingForDates: boolean;
};

const CalendarContext = createContext<CalendarContextType | null>(null);

const SYNC_AFTER = 1500;
/** An earlier sync that a deploy cut off is given up by then. */
const SYNC_AGAIN = 130_000;

const toChange = ({ session, going, every, guest_list, answers, door }: Step): Change => ({
  event_id: session.event_id,
  ...(session.key && { key: session.key }),
  going,
  ...(!every && { day: session.day }),
  ...(guest_list && { guest_list }),
  ...(answers && { answers }),
  ...(door && { door }),
});

const apply = (sessions: Session[], steps: Step[]) =>
  steps.reduce((all, step) => {
    // An event that is only for people with the link gets on the calendar when they go.
    const isThere = all.some((session) => keyOf(session) === keyOf(step.session));
    const withIt = isThere || !step.going ? all : all.concat(step.session);
    return withChange(withIt, step.session, toChange(step), step.isFull);
  }, sessions);

/** What one tap took off the calendar, to say so with a way back. Of a guest list the event says it, because a spot can be lost. */
function takenOff(steps: Step[]) {
  const [step] = steps;
  if (!step?.session.every || steps.some(({ going }) => going) || isSignUp(step.session)) return;
  return step.every
    ? `Removed ${titleOf(step.session)}`
    : `Skipped ${formatDay(startOf(step.session))}`;
}

/** What the API says no to for a reason that trying again does not change. */
function reasonOf(error: unknown) {
  const said = error instanceof ApiError && error.status === 409 ? error.answer?.error : undefined;
  if (said?.includes("moved")) return "This date was moved or canceled";
  if (said?.includes("over")) return "This event has ended";
  if (said?.includes("closed")) return "Sign-ups for this event are closed";
  if (said?.includes("one date")) return "You can only sign up for one date at a time";
  if (said?.includes("questions")) return "The questions changed. Sign up again.";
}

/** The calendar has the day in its address, so that a reload and a bookmark keep it. */
function dayInAddress() {
  const { pathname, search } = window.location;
  const day = pathname === "/" ? new URLSearchParams(search).get("day") : null;
  return day && /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)) ? day : undefined;
}

/** Of the calendar in the store. */
const CALENDAR = "calendar/";
const prefixOf = ({ isSignedIn, scheduleId, courseId }: Whose) =>
  `${CALENDAR}${isSignedIn ? `${scheduleId ?? ""}/${courseId ?? ""}` : "campus"}/`;

/** What says whether the person goes, besides the calendar. */
const ANSWERS = ["updates", "event/", "guests/", "host/", "plan/"];

export function CalendarProvider({ children }: { children: ReactNode }) {
  const schedule = useSchedule();
  const { courses, clubs, followed, currentScheduleId, chosenId, loading } = schedule;
  const { isConnected, gcalEvents } = useGoogle();
  const { isSignedIn, signIn } = useAuth();
  const toast = useToast();
  const { open, show } = useOpen();
  const [day, setDay] = useState("");
  const [{ id: host, isCourse: hostIsCourse }, setHost] = useState<OpenHost>(NO_HOST);
  /** Another number after every change, for Google. */
  const [changes, setChanges] = useState(0);
  const { data: dates, error: noDates } = useAcademicDates(isSignedIn);
  // Which ones matter depends on the campus of the courses.
  const isWaitingForDates = isSignedIn && (loading || (!dates && !noDates));
  const academicDates = useMemo(
    () => (isWaitingForDates ? [] : datesFor(courses, dates ?? [])),
    [isWaitingForDates, courses, dates],
  );
  const hasSchedule = isSignedIn && !loading && !!currentScheduleId;
  // A course that is open but not followed shows its sections too.
  const isVisited = isSignedIn && !loading && hostIsCourse && !!host && !followed.has(host);
  const visited = isVisited ? host : undefined;

  const weeks = useMemo(() => {
    const whose = { isSignedIn, scheduleId: chosenId, courseId: visited };
    return { prefix: prefixOf(whose), source: weeksFor(whose) };
  }, [isSignedIn, chosenId, visited]);
  // Another course is open, or the one that is open is followed now. What is on the screen stays until the other answer.
  const before = useRef({ prefix: weeks.prefix, host });
  useLayoutEffect(() => {
    const { prefix } = before.current;
    const isSameSemester = prefix.split("/")[1] === weeks.prefix.split("/")[1];
    if (prefix !== weeks.prefix && isSameSemester) {
      copy(prefix, weeks.prefix, before.current.host === host);
    }
    before.current = { prefix: weeks.prefix, host };
  }, [weeks.prefix, host]);
  const known = useUnder<Session[]>(weeks.prefix);

  const sync = useCallback(() => setChanges((n) => n + 1), []);
  const refresh = useCallback(() => {
    sync();
    void changed(CALENDAR, ...ANSWERS, "course/", "requests/", "manage/", "feedback", "me/plans");
  }, [sync]);

  useEffect(() => {
    setDay(dayInAddress() ?? dayKey(campusNow()));
  }, []);

  // Someone who was looking at today still is. What a list shows from today on is loaded anew.
  useNewDay((today, before) => {
    setDay((shown) => (shown === before ? today : shown));
    sync();
    void outdated("");
  });

  useEffect(() => {
    if (!isConnected || !hasSchedule) return;
    let isCurrent = true;
    const syncNow = async () => {
      try {
        const { is_synced: isSynced } = await syncGoogle();
        if (!isSynced && isCurrent) timer = setTimeout(() => void syncNow(), SYNC_AGAIN);
      } catch (error) {
        console.error("Failed to sync with Google", error);
        toast({ message: "Couldn't sync to Google Calendar" });
      }
    };
    let timer = setTimeout(() => void syncNow(), SYNC_AFTER);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [isConnected, hasSchedule, currentScheduleId, courses, clubs, changes, toast]);

  const go = useCallback(
    async function go(...steps: Step[]) {
      if (!isSignedIn) {
        if (steps[0]) rememberGo(steps[0].session);
        return signIn();
      }
      const signUp = steps.find(
        ({ session, going, guest_list }) => going && isSignUp(session) && !guest_list,
      );
      if (signUp) return show(openOf(signUp.session));
      const message = takenOff(steps);
      if (message) {
        const back = steps.map((step) => ({ ...step, going: true }));
        toast({ message, action: { label: "Undo", onClick: () => void go(...back) } });
      }
      const isNewSection = steps.some(({ session, every }) => every && session.kind === "class");
      try {
        await propose<Session[]>(
          CALENDAR,
          (sessions) => apply(sessions, steps),
          () => saveGoing(currentScheduleId, steps.map(toChange)),
          [...ANSWERS, ...(isNewSection ? [SCHEDULE] : [])],
        );
      } catch (error) {
        console.error("Failed to save what the person goes to", error);
        const reason = reasonOf(error);
        toast(
          reason
            ? { message: reason }
            : {
                message: "Couldn't save your change",
                action: { label: "Try again", onClick: () => void go(...steps) },
              },
        );
      }
      sync();
    },
    [isSignedIn, signIn, show, toast, currentScheduleId, sync],
  );

  const goTo = useCallback((date: Date) => setDay(dayKey(date)), []);

  const wanted = open && ("event" in open ? open.event : "id" in open ? open.id : undefined);
  const wantedDay = open && "day" in open ? open.day : undefined;
  const selected = useMemo(() => {
    if (wanted === undefined || open?.kind === "club" || open?.kind === "manage") return undefined;
    if (open?.kind === "own") return gcalEvents.find(({ event_id }) => event_id === wanted);
    return known.find((s) => s.event_id === wanted && (!wantedDay || s.day === wantedDay));
  }, [open, wanted, wantedDay, known, gcalEvents]);

  // What is opened from a list or a link can be in another week. Of an event on another campus it can also be on another day.
  const selectedDay = selected ? dayKey(startOf(selected)) : wantedDay;
  useEffect(() => {
    if (wantedDay && selectedDay) setDay(selectedDay);
  }, [wanted, wantedDay, selectedDay]);

  useEffect(() => {
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [sync]);

  const value = useMemo(
    () => ({
      weeks,
      known,
      go,
      refresh,
      day,
      goTo,
      selected,
      host,
      setHost,
      academicDates,
      isWaitingForDates,
    }),
    [weeks, known, go, refresh, day, goTo, selected, host, academicDates, isWaitingForDates],
  );
  return <CalendarContext.Provider value={value}>{children}</CalendarContext.Provider>;
}

export function useCalendar() {
  const context = useContext(CalendarContext);
  if (!context) throw new Error("useCalendar must be used within a CalendarProvider");
  return context;
}

const NONE: Session[] = [];

/** What is on in these weeks, each by its Sunday (YYYY-MM-DD): everything relevant to the person, and their own Google events. Loads it if needed. Someone who is not signed in gets nothing, or with `isPublic` what is on for everyone. */
export function useWeeks(sundays: string[], { isPublic = false } = {}) {
  const { isSignedIn } = useAuth();
  const { weeks } = useCalendar();
  const gcalEvents = useOwnEvents(sundays);
  const { failed: hasNoSchedule } = useSchedule();
  const isLoaded = isSignedIn || isPublic;
  const keys = isLoaded ? sundays.map((sunday) => weeks.prefix + sunday) : [];
  const { data, problem, version, retry } = useKeys<Session[]>(keys, weeks.source);
  const isThere = keys.length > 0 && data.every((week) => week !== undefined);
  const sessions = useMemo(
    () => (isThere ? [...joined(data), ...gcalEvents] : NONE),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the version says when the data is another
    [isThere, version, gcalEvents],
  );
  const failed = hasNoSchedule || !!problem;

  return {
    sessions,
    loading: isLoaded && !isThere && !failed,
    failed,
    retry,
  };
}

/** The same from `start` up to `end` (YYYY-MM-DD). */
export function useSessions(start: string, end: string, options?: { isPublic?: boolean }) {
  const found = useWeeks(start ? weeksOf(start, end) : [], options);
  const sessions = useMemo(
    () => (start ? found.sessions.filter(within(fromKey(start), fromKey(end))) : NONE),
    [found.sessions, start, end],
  );
  return { ...found, sessions };
}

/** The course or club of this panel or page, whose events the calendar then all shows. */
export function useOpenHost(id: number | undefined, isCourse: boolean) {
  const { setHost } = useCalendar();
  useEffect(() => {
    setHost({ id, isCourse });
    return () => setHost(NO_HOST);
  }, [setHost, id, isCourse]);
}
