import { campusNow } from "../utils/clock";
import { dayKey, fromKey, isThisWeek } from "../utils/days";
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

/** What people look for, and the topics that are it. */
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

/** For everyone, also without signing in. */
export const KIND_FILTERS = {
  "": "All",
  food: "Free food",
  career: "Career",
  arts: "Arts",
  sports: "Sports",
};
export const FILTERS = {
  "": "All",
  courses: "Your courses",
  clubs: "Your clubs",
  fits: "Fits your schedule",
  food: "Free food",
  career: "Career",
  arts: "Arts",
  sports: "Sports",
};
export type Filter = keyof typeof FILTERS;

/** '"Free food" events', to say what there is none of. */
export const eventsOf = (filter: Filter) => (filter ? `"${FILTERS[filter]}" events` : "events");

const isKind = ({ topics = [] }: Session, filter: Filter) =>
  !(filter in KINDS) || KINDS[filter as keyof typeof KINDS].some((topic) => topics.includes(topic));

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
  const going = sessions.filter((session) => session.going);
  const isListed = (session: Session) => {
    const isTheirs = isFollowed(session, followed);
    const isHelp = session.kind === "help";
    if ((session.kind !== "event" && !isHelp) || session.canceled) return false;
    if (!isKind(session, filter)) return false;
    // A course that is only open beside the list brings its office hours too.
    if (isHelp && !isTheirs && !saidYes(session)) return false;
    if (filter === "courses" && !isHelp) return false;
    if (filter === "clubs" && (isHelp || !isTheirs)) return false;
    return matches(session, term);
  };
  return sessions
    .filter(isListed)
    .map((session): Listed => ({ session, overlap: overlapOf(session, going) }))
    .filter(({ overlap }) => filter !== "fits" || !overlap);
}

/** What is still to come, by the day it starts. What began on an earlier day and goes on is said once, apart from the days. */
export function toDays(sessions: Session[], { from, shown, ...wanted }: Options) {
  const { filter } = wanted;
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
      (session) => (filter === "courses" ? keyOf(session) : String(belongsTo(session))),
    ).map((ofCourse) => ({
      session: ofCourse.find((session) => session.going) ?? ofCourse[0]!,
      more: ofCourse.length - 1,
    }));
    return { key, help, posters, again };
  });
  return { days, goingOn, seen };
}
