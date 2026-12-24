import { groupBy } from "../utils/helpers";
import { groupMeetings, type Meeting } from "../utils/meetings";
import type { CalendarSourceType, EventOccurrence, Organization } from "../utils/types";

export type ClubEvent = Meeting<EventOccurrence>;

/** An org's events, one per title and place: those with a date to come, soonest first, then those that are over, latest first. */
export function splitEvents(events: Organization["events"], now = new Date()) {
  const byStart = Object.values(events)
    .flat()
    .sort((a, b) => Date.parse(a.start_datetime) - Date.parse(b.start_datetime));
  const isOver = (event: EventOccurrence) => new Date(event.end_datetime) < now;
  const groups = groupBy(byStart, (event) => `${event.title}|${event.location}`);

  return {
    upcoming: groupMeetings(byStart.filter((event) => !isOver(event))),
    past: groupMeetings(groups.filter((group) => group.every(isOver)).flat()).sort(
      (a, b) =>
        Date.parse(b.events.at(-1)!.start_datetime) - Date.parse(a.events.at(-1)!.start_datetime),
    ),
  };
}

/** How many events deleting something takes away: those listed, and those of links that are turned off, which are not. */
export function countEvents(events: Organization["events"], links: CalendarSourceType[]) {
  const listed = new Set(
    Object.values(events)
      .flat()
      .map((event) => event.event_id),
  );
  return links
    .filter((link) => !link.active)
    .reduce((total, link) => total + link.event_count, listed.size);
}

/** A series added here is one event with many dates. An imported one can be a separate event for every date. */
export const eventIds = (event: ClubEvent) => [
  ...new Set(event.events.map(({ event_id }) => event_id)),
];
