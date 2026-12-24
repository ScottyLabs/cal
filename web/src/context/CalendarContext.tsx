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
import { fetchSessions, saveGoing, syncGoogle } from "~/app/utils/api/calendar";
import { addDays, dayKey, fromKey, startOfWeek } from "~/app/utils/days";
import {
  type Change,
  keyOf,
  type Lens,
  type Session,
  startOf,
  withChange,
} from "~/app/utils/session";
import { useGcalEvents } from "./GCalEventsContext";
import { useSchedule } from "./ScheduleContext";
import { useToast } from "./ToastContext";

type Range = { sessions?: Session[]; failed?: boolean };
/** A session to change, and how. Leave out `every` to change this date only. */
export type Step = { session: Session; going: boolean; every?: boolean };

type CalendarContextType = {
  ranges: Record<string, Range>;
  load: (start: string, end: string) => Promise<void>;
  /** Changes what the person goes to: at once on the screen, then on the server. */
  go: (...steps: Step[]) => Promise<void>;
  /** Loads what is shown again, after events themselves changed. */
  refresh: () => void;
  /** The day in view, YYYY-MM-DD, empty before the first render in the browser. */
  day: string;
  goTo: (day: Date) => void;
  /** Goes there too, unless the calendar already shows that week or a later one. */
  goAheadTo: (day: Date) => void;
  lens: Lens;
  setLens: (lens: Lens) => void;
  showHelp: boolean;
  setShowHelp: (show: boolean) => void;
  selected: Session | null;
  /** Opens its card, next to `anchor` when it is not on the calendar. */
  select: (session: Session | null, anchor?: DOMRect) => void;
  anchor: DOMRect | null;
  /** The keys of what is pointed at in a list. */
  pointed: string[];
  /** Highlights these on the calendar, or nothing. */
  point: (...sessions: Session[]) => void;
};

const CalendarContext = createContext<CalendarContextType | null>(null);

const HIDE_HELP = "hideHelp";
const SYNC_AFTER = 1500;

const toChange = ({ session, going, every }: Step): Change =>
  every
    ? { event_id: session.event_id, going }
    : { event_id: session.event_id, day: session.day, going };

const apply = (sessions: Session[], steps: Step[]) =>
  steps.reduce((all, step) => withChange(all, step.session, toChange(step)), sessions);

export function CalendarProvider({ children }: { children: ReactNode }) {
  const { courses, clubs, followed, currentScheduleId, loading, failed, reloadSchedule } =
    useSchedule();
  const { isGoogleConnected } = useGcalEvents();
  const toast = useToast();
  const [ranges, setRanges] = useState<Record<string, Range>>({});
  const [day, setDay] = useState("");
  const [lens, setLens] = useState<Lens>("courses");
  const [showHelp, setShowHelpState] = useState(true);
  const [selected, setSelected] = useState<Session | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [pointed, setPointed] = useState<string[]>([]);
  // The last request for each range. A change empties it, so that an answer from before it is thrown away.
  const requests = useRef<Record<string, object>>({});
  const saving = useRef(Promise.resolve());
  const opened = useRef<number | null>(null);
  const [saves, setSaves] = useState(0);
  const ready = !loading && !failed;
  const hasSchedule = ready && !!currentScheduleId && currentScheduleId > 0;
  // The page of a course that is not followed shows its sections too.
  const visited = typeof lens === "object" && !followed.has(lens.host) ? lens.host : undefined;

  useEffect(() => {
    setDay(dayKey(new Date()));
    setShowHelpState(!localStorage.getItem(HIDE_HELP));
  }, []);

  // Another schedule has other answers.
  useEffect(() => {
    setRanges({});
    setSelected(null);
  }, [currentScheduleId]);

  // Every change gives a new `load`, which every open list and calendar then calls.
  const load = useCallback(
    async (start: string, end: string) => {
      if (!ready) return;
      const key = `${start}/${end}`;
      const request = (requests.current[key] = {});
      let range: Range;
      try {
        // A day more on both sides, for people who are not in Pittsburgh's timezone.
        const [from, to] = [addDays(fromKey(start), -1), addDays(fromKey(end), 1)];
        range = {
          sessions: await fetchSessions({
            schedule_id: currentScheduleId,
            start: dayKey(from),
            end: dayKey(to),
            course_id: visited,
          }),
        };
      } catch (error) {
        console.error("Failed to load the calendar", key, error);
        range = { failed: true };
      }
      if (requests.current[key] === request) setRanges((prev) => ({ ...prev, [key]: range }));
    },
    [ready, currentScheduleId, courses, clubs, saves, visited],
  );

  useEffect(() => {
    if (!isGoogleConnected || !hasSchedule) return;
    // The first time is for a schedule that was opened, the others for a change in it.
    const changed = opened.current === currentScheduleId;
    opened.current = currentScheduleId;
    const timer = setTimeout(() => {
      syncGoogle(currentScheduleId, changed).catch((error) => {
        console.error("Failed to sync with Google", error);
        toast({ message: "Could not update Google Calendar" });
      });
    }, SYNC_AFTER);
    return () => clearTimeout(timer);
  }, [isGoogleConnected, hasSchedule, currentScheduleId, courses, clubs, saves, toast]);

  const go = async (...steps: Step[]) => {
    // Someone who deleted their last schedule needs a new one first.
    if (ready && !hasSchedule) {
      window.dispatchEvent(new Event("createSchedule"));
      return;
    }
    requests.current = {};
    setRanges((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([key, range]) => [
          key,
          range.sessions ? { sessions: apply(range.sessions, steps) } : range,
        ]),
      ),
    );
    const save = saving.current.then(() => saveGoing(currentScheduleId, steps.map(toChange)));
    saving.current = save.then(
      () => undefined,
      () => undefined,
    );
    try {
      await save;
    } catch (error) {
      console.error("Failed to save what the person goes to", error);
      toast({
        message: "Could not save that",
        action: { label: "Try again", onClick: () => void go(...steps) },
      });
    }
    const changesSection = steps.some(({ session, every }) => every && session.kind === "class");
    if (changesSection) await reloadSchedule();
    else refresh();
  };

  const refresh = useCallback(() => setSaves((n) => n + 1), []);

  const goTo = useCallback((date: Date) => setDay(dayKey(date)), []);
  const goAheadTo = useCallback(
    (date: Date) => setDay((prev) => (prev < dayKey(startOfWeek(date)) ? dayKey(date) : prev)),
    [],
  );

  const setShowHelp = useCallback((show: boolean) => {
    setShowHelpState(show);
    if (show) localStorage.removeItem(HIDE_HELP);
    else localStorage.setItem(HIDE_HELP, "1");
  }, []);

  const select = useCallback((session: Session | null, from?: DOMRect) => {
    setSelected(session);
    setAnchor(from ?? null);
    if (session) setDay(dayKey(startOf(session)));
  }, []);

  const point = useCallback((...sessions: Session[]) => setPointed(sessions.map(keyOf)), []);

  // The open one with the latest answer about it.
  const current = useMemo(() => {
    if (!selected) return null;
    const key = keyOf(selected);
    for (const { sessions } of Object.values(ranges)) {
      const found = sessions?.find((session) => keyOf(session) === key);
      if (found) return found;
    }
    return selected;
  }, [selected, ranges]);

  return (
    <CalendarContext.Provider
      value={{
        ranges,
        load,
        go,
        refresh,
        day,
        goTo,
        goAheadTo,
        lens,
        setLens,
        showHelp,
        setShowHelp,
        selected: current,
        select,
        anchor,
        pointed,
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

/** What is on from `start` up to `end` (YYYY-MM-DD): everything relevant to the person, and their own Google events. Loads it if needed. */
export function useSessions(start: string, end: string) {
  const { ranges, load } = useCalendar();
  const { gcalEvents } = useGcalEvents();
  const range = ranges[`${start}/${end}`];

  useEffect(() => {
    if (start) void load(start, end);
  }, [load, start, end]);

  const sessions = useMemo(() => {
    if (!range?.sessions) return NONE;
    const [from, to] = [fromKey(start).getTime(), fromKey(end).getTime()];
    return [...range.sessions, ...gcalEvents].filter(
      (session) =>
        Date.parse(session.start) < to &&
        (Date.parse(session.end) > from || Date.parse(session.start) >= from),
    );
  }, [range, gcalEvents, start, end]);

  return {
    sessions,
    loading: !range,
    failed: !!range?.failed,
    retry: () => void load(start, end),
  };
}

/** Sets what the calendar shows while this page is open. */
export function useLens(lens: Lens) {
  const { setLens } = useCalendar();
  const host = typeof lens === "object" ? lens.host : undefined;
  useEffect(() => {
    setLens(host === undefined ? lens : { host });
  }, [setLens, host, host === undefined ? lens : ""]);
}
