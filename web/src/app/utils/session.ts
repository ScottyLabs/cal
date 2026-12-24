import { coursePath, shortName } from "./api/organizations";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { groupBy } from "./helpers";

dayjs.extend(utc);
dayjs.extend(timezone);

/** One event on one date, as the calendar API returns it. */
export type Session = {
  event_id: number;
  /** YYYY-MM-DD in the event's timezone. */
  day: string;
  title: string;
  start: string;
  end: string;
  all_day: boolean;
  timezone: string;
  location: string;
  host_id: number;
  host: string;
  /** `own` is from the person's own Google Calendar. */
  kind: "class" | "help" | "event" | "own";
  repeats: "weekly" | "other" | null;
  /** On this date, and on every date. */
  going: boolean;
  every: boolean;
  /** Going is signing up, and the host sees who goes. */
  guest_list?: boolean;
  /** Of a class: "Lec 1" or "A". */
  section?: string;
  semester?: string;
  /** The course a help session is for. */
  course_id?: number;
};

/** What the calendar shows besides what the person goes to. */
export type Lens = "courses" | "clubs" | "events" | { host: number };

const DAY = 24 * 3600_000;

/** An all-day event is on the same day everywhere, so it gets the midnights of the person looking. */
export function onSameDay(session: Session): Session {
  if (!session.all_day) return session;
  const local = (date: string) =>
    new Date(dayjs(date).tz(session.timezone).format("YYYY-MM-DDTHH:mm:ss")).toISOString();
  return {
    ...session,
    start: local(session.start),
    end: local(session.end),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export const keyOf = (session: Session) => `${session.event_id}/${session.start}`;

export const startOf = (session: Session) => new Date(session.start);
export const endOf = (session: Session) => new Date(session.end);

/** All-day events and sales that run for weeks are not somewhere to be at a time. */
export const hasHours = (session: Session) =>
  !session.all_day && Date.parse(session.end) - Date.parse(session.start) < DAY;

export const isLecture = (session: Session) => !!session.section?.startsWith("Lec");

/** The course or club it belongs to for a student, which gives it its color. */
export const belongsTo = (session: Session) => session.course_id ?? session.host_id;

export const hostPath = (session: Session) =>
  session.kind === "class" || session.host_id === session.course_id
    ? coursePath(session.host)
    : `/clubs/${session.host_id}`;

/** "15-122 A" for a class, which the catalog calls "15122 A". */
export const titleOf = (session: Session) =>
  session.section ? `${shortName(session.host)} ${session.section}` : session.title;

/** Whether both are the same thing at different times: two sections, two office hours of a course, two dates of a meeting. */
export function sameThing(a: Session, b: Session) {
  if (a.kind !== b.kind || a.kind === "own") return false;
  if (a.kind === "help") return a.course_id === b.course_id;
  if (a.host_id !== b.host_id) return false;
  if (a.kind === "event") return a.title === b.title;
  return a.semester === b.semester && a.location === b.location && isLecture(a) === isLecture(b);
}

const overlap = (a: Session, b: Session) =>
  hasHours(a) &&
  hasHours(b) &&
  Date.parse(a.start) < Date.parse(b.end) &&
  Date.parse(b.start) < Date.parse(a.end);

/** Something else the person goes to at that time. Help is open for hours, to come and go. */
export const overlapOf = (session: Session, sessions: Session[]) =>
  sessions.find(
    (other) =>
      session.kind !== "help" &&
      other.going &&
      keyOf(other) !== keyOf(session) &&
      !sameThing(session, other) &&
      overlap(session, other),
  );

/** What an overlap is called: "15-122" or "KGB". */
export const nameOf = (session: Session) =>
  session.kind === "own" ? session.title : shortName(session.host);

/** When else the same thing happens: what fits first, then the nearest. Sections that meet at the same time are together. */
export function otherTimes(session: Session, sessions: Session[], now = new Date()) {
  const distance = (other: Session) =>
    Math.abs(Date.parse(other.start) - Date.parse(session.start));
  const others = sessions.filter(
    (other) =>
      !other.going &&
      keyOf(other) !== keyOf(session) &&
      sameThing(session, other) &&
      endOf(other) > now,
  );
  return groupBy(others, ({ start, end }) => `${start}/${end}`)
    .map((group) => ({ sessions: group, overlap: overlapOf(group[0]!, sessions) }))
    .sort(
      (a, b) =>
        Number(!!a.overlap) - Number(!!b.overlap) ||
        distance(a.sessions[0]!) - distance(b.sessions[0]!),
    );
}

export type Visibility = {
  lens: Lens;
  /** Ids of the courses and clubs the person follows. */
  followed: Set<number>;
  hidden: Set<number>;
  showHelp: boolean;
  /** The one that is open, with the same thing at other times around it. */
  selected?: Session;
};

export function isVisible(session: Session, view: Visibility) {
  const { lens, followed, hidden, showHelp, selected } = view;
  const owner = belongsTo(session);
  if (typeof lens === "object" && owner === lens.host) return true;
  if (session.kind === "own") return true;
  if (hidden.has(owner)) return false;
  if (session.going) return true;
  if (selected && (keyOf(selected) === keyOf(session) || sameThing(selected, session))) return true;
  switch (lens) {
    case "events":
      return session.kind === "event";
    case "clubs":
      return session.kind === "event" && followed.has(owner);
    case "courses":
      return session.kind === "help" ? showHelp : session.kind === "event" && followed.has(owner);
    default:
      return false;
  }
}

/** A change to what the person goes to. Without a day it is about every date. `guest_list`: they were told that the host will see their name, without which the API refuses to sign them up. */
export type Change = { event_id: number; day?: string; going: boolean; guest_list?: boolean };

const isSameSeries = (a: Session, b: Session) =>
  a.event_id === b.event_id || (a.kind === "event" && !!a.repeats && sameThing(a, b));

/** The sessions as they will be once the API has made the change to `target`. */
export function withChange(sessions: Session[], target: Session, { day, going }: Change) {
  return sessions.map((session) => {
    // What was found by a search does not say whether it repeats.
    if (day && (target.repeats || session.repeats)) {
      return session.event_id === target.event_id && session.day === day
        ? { ...session, going }
        : session;
    }
    if (target.kind === "class" && sameThing(target, session)) {
      const chosen = session.section === target.section;
      return { ...session, going: chosen, every: chosen };
    }
    return isSameSeries(session, target) ? { ...session, going, every: going } : session;
  });
}
