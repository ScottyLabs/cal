import type { Club, Course } from "../../utils/types";
import type { SearchResults } from "../../utils/api/search";
import { shortName } from "../../utils/api/organizations";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { type ListedEvent, toSession } from "../../utils/event";
import { type Open, openOf } from "../../utils/open";
import { endOf, hasHours, type Session, startOf } from "../../utils/session";

/** One line of the search. */
export type Option = {
  to: Open;
  /** Whose number or logo it starts with. */
  host: { id: number; name: string; logo?: string | null };
  title: string;
  /** Next to the title. */
  detail?: string;
  /** At the end of the line: what it is, or when. */
  note: string;
};

/** "Thu, Jan 28, 6:30 PM", or when it ends if it has been going on for days. */
function whenOf(session: Session) {
  const start = startOf(session);
  if (hasHours(session)) return `${formatDay(start)}, ${formatStart(start)}`;
  // It ends at midnight after its last day.
  const last = new Date(endOf(session).getTime() - 1);
  return start < new Date() && last.toDateString() !== start.toDateString()
    ? `Until ${formatDay(last)}`
    : formatDay(start);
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

const clubOption = (id: number, name: string, logo?: string | null): Option => ({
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
    // The number of a course already says who holds it.
    detail: event.org_type === "COURSE" ? undefined : session.host,
    note: whenOf(session),
  };
}

export const ownOptions = (courses: Course[], clubs: Club[]): Option[] => [
  ...courses.map(({ org_id, name }) => courseOption(org_id, name)),
  ...clubs.map(({ org_id, name, logo }) => clubOption(org_id, name, logo)),
];

export const foundOptions = ({ courses, clubs, events }: SearchResults): Option[] => [
  ...courses.map(({ id, number, name }) => courseOption(id, `${number} ${name}`)),
  ...clubs.map(({ id, name, logo, next_event: next }) => {
    const option = clubOption(id, name, logo);
    if (!next) return option;
    const session = toSession({ ...next, id, org_id: String(id), org: name, location: "" });
    return { ...option, note: `Next ${whenOf(session)}` };
  }),
  ...events.map(eventOption),
];
