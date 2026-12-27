import { campusNow } from "../../utils/clock";
import type { Club, Course } from "../../utils/types";
import type { OpenPlan } from "../../utils/api/plans";
import type { SearchResults } from "../../utils/api/search";
import { shortName } from "../../utils/api/organizations";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { addDays, dayKey } from "../../utils/days";
import { type ListedEvent, toSession } from "../../utils/event";
import { loadClubNames, loadCourseNames } from "../../utils/names";
import { FIND_PATH, type Open, openOf, pathOf, planPath } from "../../utils/open";
import { findOrgs, toOption } from "../../utils/orgSearch";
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
  /** An event that has no time yet, which only has a page. */
  | { path: string }
);

/** The page of its own. */
export const pageOf = (option: Option) => ("to" in option ? pathOf(option.to)! : option.path);

const planOption = ({ token, title }: OpenPlan): Option => ({
  path: planPath(token),
  title,
  note: "Find a time",
});

/** "Sun 11:30 AM" in the coming days, then "Jan 28, 6:30 PM". What has been going on for days says until when. */
function whenOf(session: Session) {
  const start = startOf(session);
  const monthDay = (date: Date) => formatDay(date).replace(/^\w+, /u, "");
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

function eventOption(event: ListedEvent): Option {
  const session = toSession(event);
  return {
    to: openOf(session),
    host: { id: session.host_id, name: session.host, logo: session.logo },
    title: session.title,
    note: whenOf(session),
  };
}

export const ownOptions = (courses: Course[], clubs: Club[], plans: OpenPlan[]): Option[] => [
  ...plans.map(planOption),
  ...courses.map(({ org_id, name }) => courseOption(org_id, name)),
  ...clubs.map(({ org_id, name, logo }) => clubOption(org_id, name, logo)),
];

/** Courses and clubs whose name comes close, for a term with a typo. */
export async function closeOptions(term: string): Promise<Option[]> {
  const [courses, clubs] = await Promise.all([loadCourseNames(), loadClubNames()]);
  const logos = new Map(clubs.map(({ id, logo }) => [id, logo]));
  const names = clubs.map(({ id, name }) => toOption(id, name));
  return [
    ...findOrgs(names, term, 4).map(({ id, name }) => clubOption(id, name, logos.get(id) ?? null)),
    ...findOrgs(courses, term, 4).map(({ id, name }) => courseOption(id, name)),
  ];
}

export const foundOptions = ({ courses, clubs, events }: SearchResults): Option[] => [
  ...courses.map(({ id, number, name }) => courseOption(id, `${number} ${name}`)),
  ...events.map(eventOption),
  ...clubs.map(({ id, name, logo }) => clubOption(id, name, logo)),
];

const isCourse = (option: Option) => "to" in option && option.to.kind === "course";

const FIND: Option = { path: FIND_PATH, title: "Find a time", note: "With others" };
/** What else it is called. */
const FIND_NAMES = ["find a time", "when2meet", "doodle", "availability", "schedule a meeting"];

/** The way to one, for who types the start of its name. */
export const findOption = (term: string): Option[] =>
  term.length > 3 && FIND_NAMES.some((name) => name.startsWith(term.toLowerCase())) ? [FIND] : [];

/** With those of the person's own plans that have this name. "15-440" is the course before it is the project. */
export function withPlans(options: Option[], plans: OpenPlan[], term: string): Option[] {
  const names = plans.map(({ title }, index) => toOption(index, title));
  const found = findOrgs(names, term).map(({ id }) => planOption(plans[id]!));
  const first = options.findIndex((option) => !isCourse(option));
  const at = first < 0 ? options.length : first;
  return [...options.slice(0, at), ...found, ...options.slice(at)];
}
