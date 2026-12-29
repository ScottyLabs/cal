import { campusNow } from "../../utils/clock";
import type { Club, Course } from "../../utils/types";
import type { OpenPlan } from "../../utils/api/plans";
import type { SearchIndex } from "../../utils/api/search";
import { type CourseName, shortName } from "../../utils/api/organizations";
import type { AcademicDate } from "../../utils/academicDates";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { addDays, dayKey, fromKey } from "../../utils/days";
import { FIND_PATH, type Open, openOf, pathOf, planPath } from "../../utils/open";
import { type Findable, inCourse, searchAll, toFindable } from "../../utils/search";
import { endOf, hasHours, type Session, startOf } from "../../utils/session";
import { weekday } from "../calendar/DayNumber";

/** One line of the search. */
export type Option = {
  title: string;
  /** At the end of the line: what it is, or when. */
  note: string;
} & (
  | {
      to: Open;
      /** Whose number or logo it starts with. */
      host: { id: number; name: string; logo?: string | null };
    }
  /** An event that has no time yet, or a day of the calendar. */
  | { path: string; day?: string }
);

/** The page of its own. */
export const pageOf = (option: Option) => ("to" in option ? pathOf(option.to)! : option.path);

const planOption = ({ token, title }: OpenPlan): Option => ({
  path: planPath(token),
  title,
  note: "Find a time",
});

const monthDay = (date: Date) => formatDay(date).replace(/^\w+, /u, "");

/** "Sun 11:30 AM" in the coming days, then "Jan 28, 6:30 PM". What has been going on for days says until when. */
function whenOf(session: Session) {
  const start = startOf(session);
  const isSoon = start.getTime() < addDays(campusNow(), 6).getTime();
  if (hasHours(session)) {
    return `${isSoon ? weekday(start) : `${monthDay(start)},`} ${formatStart(start)}`;
  }
  // It ends at midnight after its last day.
  const last = new Date(endOf(session).getTime() - 1);
  if (start < campusNow() && dayKey(last) !== dayKey(start)) return `Until ${monthDay(last)}`;
  return isSoon ? weekday(start) : monthDay(start);
}

const courseOption = (id: number, name: string): Option => {
  const number = shortName(name);
  return {
    to: { kind: "course", number },
    host: { id, name },
    title: name.slice(number.length + 1),
    note: "Course",
  };
};

const clubOption = (id: number, name: string, logo: string | null): Option => ({
  to: { kind: "club", id },
  host: { id, name, logo },
  title: name,
  note: "Club",
});

const eventOption = (session: Session): Option => ({
  to: openOf(session),
  host: { id: session.host_id, name: session.host, logo: session.logo },
  title: session.title,
  note: whenOf(session),
});

const dateOption = ({ day, name }: AcademicDate): Option => ({
  path: `/?day=${day}`,
  day,
  title: name,
  note: monthDay(fromKey(day)),
});

export const ownOptions = (courses: Course[], clubs: Club[], plans: OpenPlan[]): Option[] => [
  ...plans.map(planOption),
  ...courses.map(({ org_id, name }) => courseOption(org_id, name)),
  ...clubs.map(({ org_id, name, logo }) => clubOption(org_id, name, logo)),
];

/** What the search looks through. */
type Sources = {
  courses: Findable<CourseName>[];
  events: Findable<Session>[];
  hosts: SearchIndex["hosts"];
  dates: AcademicDate[];
  plans: OpenPlan[];
};

/** Ready to be searched, once for all that is typed. */
export function toLists({ courses, events, hosts, dates, plans }: Sources) {
  const today = dayKey(campusNow());
  const seen = new Set<string>();
  // Of a break the first day that is left.
  const toCome = dates.filter(({ day, name }) => {
    if (day < today || seen.has(name)) return false;
    seen.add(name);
    return true;
  });
  return [
    courses,
    // "15-440" is the course before it is the project.
    plans.map((plan) => toFindable(planOption(plan), plan.title)),
    toCome.map((date) => toFindable(date, date.name)),
    events,
    hosts.map((host) => toFindable(host, host.name, [host.tags.join(" "), host.words])),
  ] as const;
}

const FIND: Option = { path: FIND_PATH, title: "Find a time", note: "With others" };
/** What else it is called. */
const FIND_NAMES = ["find a time", "when2meet", "doodle", "availability", "schedule a meeting"];

/** The way to one, for who types the start of its name. */
export const findOption = (term: string): Option[] =>
  term.length > 3 && FIND_NAMES.some((name) => name.startsWith(term.toLowerCase())) ? [FIND] : [];

const MOST = 6;

/** The best of each kind. */
export function findOptions(lists: ReturnType<typeof toLists>, term: string): Option[] {
  const [courses, plans, dates, events, hosts] = searchAll([...lists], inCourse(term).term);
  return [
    ...courses.slice(0, MOST).map(({ id, name }) => courseOption(id, name)),
    ...plans.slice(0, MOST),
    ...dates.slice(0, MOST).map(dateOption),
    ...events.slice(0, MOST).map(eventOption),
    ...hosts.slice(0, MOST).map(({ id, name, logo }) => clubOption(id, name, logo)),
  ];
}
