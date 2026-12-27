import { campusNow } from "../utils/clock";
import { addDays, dayKey, fromKey, isThisWeek } from "../utils/days";
import { matches } from "../utils/event";
import { groupBy } from "../utils/helpers";
import {
  belongsTo,
  isFollowed,
  endOf,
  hasHours,
  keyOf,
  overlapOf,
  saidYes,
  type Session,
  startOf,
} from "../utils/session";

/** How many days load at a time. */
export const DAYS = 28;

/** The topics that are each of `WHAT`. */
const KINDS = {
  food: ["Free Food"],
  career: [
    "Career Recruiting",
    "Professional",
    "Networking",
    "Information Session",
    "Interview Prep",
  ],
  arts: ["Art", "Performance", "Music", "Dance"],
  sports: ["Sports", "Sports and Recreation", "Fitness", "Outdoors"],
};

/** What people look for, for everyone. */
export const WHAT = { food: "Free food", career: "Career", arts: "Arts", sports: "Sports" };
/** What it has to do with the person. */
export const WHOSE = { courses: "Your courses", clubs: "Your clubs", fits: "Fits your schedule" };
/** One of each, or none. */
export type Filter = { whose?: keyof typeof WHOSE; what?: keyof typeof WHAT };
export const ALL: Filter = {};

const FROM = {
  courses: " from your courses",
  clubs: " from your clubs",
  fits: " that fit your schedule",
};

/** "free food events that fit your schedule", to say what there is none of. */
export const eventsOf = ({ whose, what }: Filter) =>
  `${what ? `${WHAT[what].toLowerCase()} ` : ""}events${whose ? FROM[whose] : ""}`;

/** The days that the list loads together with this one. */
export function partOf(day: string, today: Date) {
  const away = Math.round((fromKey(day).getTime() - fromKey(dayKey(today)).getTime()) / 86_400_000);
  const first = Math.floor(away / DAYS) * DAYS;
  return [dayKey(addDays(today, first)), dayKey(addDays(today, first + DAYS))] as const;
}

const isKind = ({ topics = [] }: Session, what: Filter["what"]) =>
  !what || KINDS[what].some((topic) => topics.includes(topic));

export type Listed = {
  session: Session;
  /** What the person goes to at that time. */ overlap?: Session;
};
/** Office hours of one course: the first of the day, and how many come after it. */
export type Help = { session: Session; more: number };
export type Day = {
  /** YYYY-MM-DD */
  key: string;
  help: Help[];
  posters: Listed[];
  /** What comes again and again has a poster only this week. */
  again: Listed[];
};

type Wanted = {
  term: string;
  filter: Filter;
  /** Ids of the courses and clubs the person follows. */
  followed: Set<number>;
};
type Options = Wanted & {
  /** The first day of these sessions. */
  from: Date;
  /** What has had a poster on an earlier day, by `titleKey`. */
  shown: Set<string>;
};

/** What began last night and is still on belongs to today. */
function dayOf(session: Session, today: string) {
  const day = dayKey(startOf(session));
  return day < today ? today : day;
}

const titleKey = ({ host_id, title }: Session) => `${host_id}/${title}`;

/** What the search and the filter leave of everything on campus, and of the office hours of the person's courses. */
export function listed(sessions: Session[], { term, filter, followed }: Wanted): Listed[] {
  const { whose, what } = filter;
  const going = sessions.filter((session) => session.going);
  const isListed = (session: Session) => {
    const isTheirs = isFollowed(session, followed);
    const isHelp = session.kind === "help";
    if ((session.kind !== "event" && !isHelp) || session.canceled) return false;
    if (!isKind(session, what)) return false;
    // A course that is only open beside the list brings its office hours too.
    if (isHelp && !isTheirs && !saidYes(session)) return false;
    if (whose === "courses" && !isHelp) return false;
    if (whose === "clubs" && (isHelp || !isTheirs)) return false;
    return matches(session, term);
  };
  return sessions
    .filter(isListed)
    .map((session): Listed => ({ session, overlap: overlapOf(session, going) }))
    .filter(({ overlap }) => whose !== "fits" || !overlap);
}

/** What is still to come, by the day it starts. What began on an earlier day and goes on is said once, apart from the days. */
export function toDays(sessions: Session[], { from, shown, ...wanted }: Options) {
  const { whose } = wanted.filter;
  const now = campusNow();
  const today = dayKey(now);
  const isFirst = dayKey(from) === today;
  const seen = new Set(shown);
  const toCome = listed(sessions, wanted).filter(
    ({ session }) => endOf(session) > now && (isFirst || startOf(session) >= from),
  );

  const isGoingOn = ({ session }: Listed) =>
    !hasHours(session) && startOf(session) < fromKey(today);
  const goingOn = toCome.filter(isGoingOn);
  const starting = toCome
    .filter((entry) => !isGoingOn(entry))
    .sort((a, b) => Date.parse(a.session.start) - Date.parse(b.session.start));

  const days = groupBy(starting, ({ session }) => dayOf(session, today)).map((entries): Day => {
    const key = dayOf(entries[0]!.session, today);
    const isNear = isThisWeek(fromKey(key));
    const events = entries.filter(({ session }) => session.kind === "event");
    const isAgain = ({ session }: Listed) => !isNear && seen.has(titleKey(session));
    const again = events.filter(isAgain);
    const posters = events.filter((entry) => !isAgain(entry));
    for (const { session } of posters) seen.add(titleKey(session));
    const help = groupBy(
      entries.filter(({ session }) => session.kind === "help").map(({ session }) => session),
      // Asked for on their own, each has its row.
      (session) => (whose === "courses" ? keyOf(session) : String(belongsTo(session))),
    ).map((ofCourse) => ({
      session: ofCourse.find((session) => session.going) ?? ofCourse[0]!,
      more: ofCourse.length - 1,
    }));
    return { key, help, posters, again };
  });
  return { days, goingOn, seen };
}
