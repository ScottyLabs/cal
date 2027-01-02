import { campusNow } from "../../utils/clock";
import type { Club, Course } from "../../utils/types";
import type { OpenPlan } from "../../utils/api/plans";
import type { SearchIndex } from "../../utils/api/search";
import { type CourseName, shortName } from "../../utils/api/organizations";
import type { AcademicDate } from "../../utils/academicDates";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { dateIn } from "../../utils/dateIn";
import { addDays, dayKey, fromKey } from "../../utils/days";
import { type Open, openOf, pathOf, planPath } from "../../utils/open";
import { type Findable, inCourse, findAll, toFindable } from "../../utils/search";
import { whereShort } from "../../utils/places";
import { endOf, hasHours, hostNames, type Session, startOf } from "../../utils/session";
import type { IconName } from "../ui/Icon";
import { weekday } from "../calendar/DayNumber";

/** One line of the search. */
export type Option = {
  title: string;
  /** At the end of the line: what it is, or when. */
  note: string;
  /** Below it: where it is and who holds it. */
  about?: string;
} & (
  | {
      to: Open;
      /** Whose number or logo it starts with. */
      host: { id: number; name: string; logo?: string | null };
    }
  /** An event that has no time yet, a day of the calendar, or a page of the app. */
  | { path: string; day?: string; icon?: IconName }
  /** What the menu does. */
  | { act: () => void; icon: IconName }
);

/** The page of its own. */
export const pageOf = (option: Exclude<Option, { act: () => void }>) =>
  "to" in option ? pathOf(option.to)! : option.path;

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
    note: "",
  };
};

const clubOption = (id: number, name: string, logo: string | null): Option => ({
  to: { kind: "club", id },
  host: { id, name, logo },
  title: name,
  note: "",
});

const eventOption = (session: Session): Option => ({
  to: openOf(session),
  host: { id: session.host_id, name: session.host, logo: session.logo },
  title: session.title,
  note: whenOf(session),
  about: [whereShort(session), hostNames(session)].filter(Boolean).join(", "),
});

const withYear = (date: Date, text: string) =>
  date.getFullYear() === campusNow().getFullYear() ? text : `${text}, ${date.getFullYear()}`;

/** One that is over: on which day it was. */
const pastOption = (session: Session): Option => ({
  ...eventOption(session),
  note: withYear(startOf(session), monthDay(startOf(session))),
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
  /** What the person went to. */
  past: Findable<Session>[];
  hosts: SearchIndex["hosts"];
  dates: AcademicDate[];
  plans: OpenPlan[];
};

/** Ready to be searched, once for all that is typed. */
export function toLists({ courses, events, past, hosts, dates, plans }: Sources) {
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
    past,
  ] as const;
}

/** Of its best, those that are called so, and those that only say it somewhere. */
function split<T>(found: { item: T; isNamed: boolean }[], toOption: (item: T) => Option) {
  const best = found.slice(0, MOST);
  const of = (isNamed: boolean) =>
    best.filter((one) => one.isNamed === isNamed).map(({ item }) => toOption(item));
  return { named: of(true), beside: of(false) };
}

const MOST = 6;

/** The best of each kind. A number is a course. With words people look for an event or a club, and a course only has them in its title. `isKnown`: what was typed is a day or something of the app, and no typo of anything else. */
export function findOptions(
  lists: ReturnType<typeof toLists>,
  typed: string,
  isKnown: boolean,
): Option[] {
  const { term } = inCourse(typed);
  const found = findAll([...lists], term, isKnown);
  const [ofCourses, ofPlans, ofDates, ofEvents, ofHosts, ofPast] = found;
  const courses = split(ofCourses, ({ id, name }) => courseOption(id, name)).named;
  const plans = ofPlans.slice(0, MOST).map(({ item }) => item);
  const dates = split(ofDates, dateOption).named;
  const events = split(ofEvents, eventOption);
  const clubs = split(ofHosts, ({ id, name, logo }) => clubOption(id, name, logo));
  const past = split(ofPast, pastOption).named;
  const isNumber = /\d/.test(term);
  return [
    ...(isNumber ? courses : []),
    ...plans,
    ...dates,
    ...events.named,
    ...clubs.named,
    ...(isNumber ? [] : courses),
    ...events.beside,
    // Hiking is in the text of a club that is not called so, and operations are no opera.
    ...(events.named.length + clubs.named.length > 0 ? [] : clubs.beside),
    ...past,
  ];
}

/** A day that is typed: "oct 14", "saturday", "tonight". Events begin with today. Someone who is not signed in has no days of their own. */
export function dayOptions(term: string, isSignedIn: boolean): Option[] {
  const now = campusNow();
  const date = dateIn(term, now);
  if (!date) return [];
  const day = dayKey(date);
  const title = withYear(date, formatDay(date));
  const events: Option = { path: "/events", icon: "events", title: "Events today", note: title };
  return [
    ...(day === dayKey(now) ? [events] : []),
    ...(isSignedIn ? [{ path: `/?day=${day}`, day, title, note: "Your day" }] : []),
  ];
}
