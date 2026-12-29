import { shortName } from "./api/organizations";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { campusNow, CLOCK, instantAt, onCampus } from "./clock";
import { dayKey, startOfWeek } from "./days";
import { groupBy } from "./helpers";
import type { Answers } from "./types";

dayjs.extend(utc);
dayjs.extend(timezone);

export type SecondHost = { id: number; name: string; logo?: string | null };

/** One event on one date, as the calendar API returns it. */
export type Session = {
  event_id: number;
  /** In the link of an event that only people with the link can see. */
  key?: string | null;
  /** YYYY-MM-DD in the event's timezone. */
  day: string;
  title: string;
  start: string;
  end: string;
  all_day: boolean;
  timezone: string;
  location: string;
  /** The place that its text names, when `location` does not say where it is. */
  place_in_text?: string | null;
  host_id: number;
  host: string;
  /** Of a club, when it has one. */
  logo?: string | null;
  /** The host is someone under their own name. */
  is_personal?: boolean;
  /** The second host, which holds it together with the first. */
  cohost?: SecondHost | null;
  /** `own` is from the person's own Google Calendar. */
  kind: "class" | "help" | "event" | "own";
  repeats: "weekly" | "other" | null;
  /** On this date, and on every date. */
  going: boolean;
  every: boolean;
  /** They signed up for this date when all spots were taken. They are not going then. */
  waiting?: boolean;
  /** It was deleted, and the person had wanted to go. */
  canceled?: boolean;
  /** "Free Food", "Music": as its source names them. */
  topics?: string[];
  /** Going is signing up, and the host sees who goes. */
  guest_list?: boolean;
  /** Where people sign up, if not here. */
  signup_url?: string | null;
  /** The last moment to sign up here. */
  signup_closes?: string | null;
  /** The person is one of those who hold it. They take no spot and are not on the guest list. */
  hosting?: boolean;
  /** See PosterEvent. */
  poster?: number | null;
  picture?: string | null;
  /** When it would have been, for people who knew that. */
  moved_from?: string | null;
  /** Of a class: "Lec 1" or "A". */
  section?: string;
  semester?: string;
  /** Of a lecture, and probably only for its exams. */
  is_evening?: boolean;
  /** "Pittsburgh, Pennsylvania". The location of a class is its room, if that is known. */
  campus?: string;
  /** It is in Pittsburgh, and all classes of the person are on another campus. */
  is_far?: boolean;
  /** The course a help session is for. */
  course_id?: number;
  /** One of the person's courses, whose number is in the title of what someone else holds. */
  about_course?: number | null;
  /** Of their own Google Calendar: the event there. */
  link?: string;
};

const DAY = 24 * 3600_000;

/** An all-day event is on the same day everywhere, so it gets the midnights of our clock. */
export function onSameDay<T extends Pick<Session, "start" | "end" | "all_day" | "timezone">>(
  session: T,
): T {
  if (!session.all_day) return session;
  const local = (date: string) =>
    instantAt(dayjs(date).tz(session.timezone).format("YYYY-MM-DDTHH:mm:ss"));
  return {
    ...session,
    start: local(session.start),
    end: local(session.end),
    timezone: CLOCK,
  };
}

export const keyOf = (session: Session) => `${session.event_id}/${session.start}`;

export const startOf = (session: Pick<Session, "start">) => onCampus(session.start);
export const endOf = (session: Pick<Session, "end">) => onCampus(session.end);

const AN_HOUR = 3600_000;
type Times = Pick<Session, "start" | "end">;

/** Without a known end, that is the start. */
export const hasEnd = ({ start, end }: Times) => Date.parse(end) > Date.parse(start);

/** To ask whether it is over, or what is on at the same time. Without a known end it is on for an hour, as in the API. To show, there is only `endOf`. */
export const overAt = (session: Times) => onCampus(over(session));
const over = (session: Times) =>
  hasEnd(session) ? Date.parse(session.end) : Date.parse(session.start) + AN_HOUR;
export const isOver = (session: Times) => overAt(session) < campusNow();

/** All-day events and sales that run for weeks are not somewhere to be at a time. */
export const hasHours = (session: Pick<Session, "start" | "end" | "all_day">) =>
  !session.all_day && Date.parse(session.end) - Date.parse(session.start) < DAY;

export const isLecture = (session: Session) => !!session.section?.startsWith("Lec");

/** What the API has as the section of a final exam. Nobody chooses it: it comes with a section. */
export const EXAM = "Final exam";
export const isExam = ({ section }: Session) => section === EXAM;
/** A class that nobody can take in place of another one. */
export const isAlone = (session: Session) => isExam(session) || !!session.is_evening;

/** The course or club it belongs to for a student, which gives it its color. */
export const belongsTo = (session: Session) => session.course_id ?? session.host_id;

/** The course or club it belongs to, and its second host. */
export const hostIds = (session: Session) => [
  belongsTo(session),
  ...(session.cohost ? [session.cohost.id] : []),
];

/** Whether this course or club is one of its hosts. */
export const isHeldBy = (session: Session, id?: number) =>
  id !== undefined && hostIds(session).includes(id);

/** Whether the person follows one of its hosts. */
export const isFollowed = (session: Session, followed: Set<number>) =>
  hostIds(session).some((id) => followed.has(id));

/** "KGB and Origami Club" */
export const hostNames = ({ host, cohost }: Pick<Session, "host" | "cohost">) =>
  cohost ? `${host} and ${cohost.name}` : host;

/** "15-122 A" for a class, which the catalog calls "15122 A". */
export const titleOf = (session: Session) =>
  session.section ? `${shortName(session.host)} ${session.section}` : session.title;

/** Whether both are the same thing at different times: two sections, two office hours of a course, two dates of a meeting. */
export function sameThing(a: Session, b: Session) {
  if (a.kind !== b.kind || a.kind === "own") return false;
  if (a.kind === "help") return a.course_id === b.course_id;
  if (a.host_id !== b.host_id) return false;
  // That of another section is not another time for this one.
  if (isAlone(a) || isAlone(b)) return a.event_id === b.event_id;
  if (a.kind === "event") return a.title === b.title;
  return a.semester === b.semester && a.campus === b.campus && isLecture(a) === isLecture(b);
}

const overlap = (a: Session, b: Session) =>
  hasHours(a) && hasHours(b) && Date.parse(a.start) < over(b) && Date.parse(b.start) < over(a);

/** Something else the person goes to at that time. Help is open for hours, to come and go. */
export const overlapOf = (session: Session, sessions: Session[]) =>
  sessions.find(
    (other) =>
      session.kind !== "help" &&
      other.kind !== "help" &&
      other.going &&
      keyOf(other) !== keyOf(session) &&
      !sameThing(session, other) &&
      overlap(session, other),
  );

/** Whether going is signing up for them. */
export const isSignUp = ({ guest_list, hosting }: Session) => !!guest_list && !hosting;

/** Whether it is too late for them to sign up. */
export const isClosed = (session: Session) =>
  isSignUp(session) &&
  !saidYes(session) &&
  !!session.signup_closes &&
  onCampus(session.signup_closes) <= campusNow();

/** Whether the person goes, or waits for a spot. */
export const saidYes = ({ going, waiting }: Session) => going || !!waiting;

const weekOf = (session: Session) => dayKey(startOfWeek(startOf(session)));

/** They go every time but this one, and not to another section in its place. */
export const isSkipped = (session: Session, sessions: Session[]) =>
  session.every &&
  !saidYes(session) &&
  !sessions.some(
    (other) =>
      other.going &&
      !other.every &&
      sameThing(session, other) &&
      weekOf(other) === weekOf(session),
  );

/** What it is called where there is little room: "15-122" or "Game night". That it is an exam always has room. */
export function nameOf(session: Session) {
  if (isExam(session)) return titleOf(session);
  return session.kind === "class" || session.kind === "help"
    ? shortName(session.host)
    : session.title;
}

/** Their own section comes first among those at one time, also in a week in which they left it. */
export const ownFirst = (sessions: Session[]) =>
  [...sessions].sort((a, b) => Number(b.every) - Number(a.every));

/** When else the same thing happens: what fits first, then the nearest. Sections that meet at the same time are together. */
export function otherTimes(session: Session, sessions: Session[], now = campusNow()) {
  const distance = (other: Session) =>
    Math.abs(Date.parse(other.start) - Date.parse(session.start));
  const others = sessions.filter(
    (other) =>
      !other.going &&
      keyOf(other) !== keyOf(session) &&
      sameThing(session, other) &&
      overAt(other) > now,
  );
  return groupBy(ownFirst(others), ({ start, end }) => `${start}/${end}`)
    .map((group) => ({ sessions: group, overlap: overlapOf(group[0]!, sessions) }))
    .sort(
      (a, b) =>
        Number(!!a.overlap) - Number(!!b.overlap) ||
        // Whoever looks for another time has little use for the same one.
        Number(distance(a.sessions[0]!) === 0) - Number(distance(b.sessions[0]!) === 0) ||
        distance(a.sessions[0]!) - distance(b.sessions[0]!),
    );
}

export type Visibility = {
  /** Ids of the courses and clubs the person follows. */
  followed: Set<number>;
  /** The course or club that is open: everything it holds is there. */
  host?: number;
  /** Where the person's own classes are. Sections on another campus are not open to them. */
  campuses?: Set<string | undefined>;
  /** The one that is open, with the same thing at other times around it. */
  selected?: Session;
};

/** What the person goes to, and what is open to them from what they follow. Sections they are not in are only there while their course is open. */
export function isVisible(session: Session, { followed, host, campuses, selected }: Visibility) {
  if (saidYes(session) || session.canceled || session.kind === "own") return true;
  if (session.kind === "class" && campuses?.size && !campuses.has(session.campus)) return false;
  if (isHeldBy(session, host)) return true;
  if (selected && (keyOf(selected) === keyOf(session) || sameThing(selected, session))) return true;
  return session.kind !== "class" && (!!session.hosting || isFollowed(session, followed));
}

/** A change to what the person goes to. `key` is that of the session. Without a day it is about every date. `guest_list`: they were told that the host will see their name, without which the API refuses to sign them up. `answers`: to the questions of the host. `door`: the key of someone who scanned the code at the door, who is then checked in too. */
export type Change = {
  event_id: number;
  key?: string;
  day?: string;
  going: boolean;
  guest_list?: boolean;
  answers?: Answers;
  door?: string;
};

const isSameSeries = (a: Session, b: Session) =>
  a.event_id === b.event_id || (a.kind === "event" && !!a.repeats && sameThing(a, b));

/** The sessions as they will be once the API has made the change to `target`. `isFull`: signing up is for the waitlist. */
export function withChange(
  sessions: Session[],
  target: Session,
  { day, going: isYes }: Change,
  isFull = false,
) {
  const going = isYes && !isFull;
  const waiting = isYes && isFull;
  return sessions.map((session) => {
    // What was found by a search does not say whether it repeats.
    if (day && (target.repeats || session.repeats)) {
      return session.event_id === target.event_id && session.day === day
        ? { ...session, going, waiting }
        : session;
    }
    if (target.kind === "class" && !isAlone(target) && sameThing(target, session)) {
      const chosen = session.section === target.section;
      return { ...session, going: chosen, every: chosen };
    }
    return isSameSeries(session, target) ? { ...session, going, waiting, every: isYes } : session;
  });
}
