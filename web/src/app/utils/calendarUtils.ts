import type { EventInput } from "@fullcalendar/core";
import { NO_ORG_COLOR } from "./orgColors";
import { GCalEvent, FullCalendarEvent } from "./types";

// need to add more fields to this, such as location, description, source, etc.
export function formatGCalEvent(event: GCalEvent, cmuCalIds: string[]): FullCalendarEvent {
  const formattedEvent: FullCalendarEvent = {
    id: `${event.title}-${event.start}`,
    title: event.title == null || event.title === "" ? "Untitled Event" : event.title,
    start: event.allDay ? event.start : new Date(event.start),
    end: event.allDay ? event.end : new Date(event.end),
    allDay: event.allDay,
    extendedProps: {
      calendarId: event.calendarId,
      location: event.location ?? "",
      description: event.description ?? "",
      source_url: event.source_url ?? "",
    },
  };
  if (cmuCalIds.includes(event.calendarId)) {
    return {
      ...formattedEvent,
      classNames: ["cmucal-event"],
    };
  } else {
    return {
      ...formattedEvent,
      classNames: ["gcal-event"],
    };
  }
}

const DAY = { weekday: "short", month: "short", day: "numeric" } as const;
const dayFormat = new Intl.DateTimeFormat("en-US", DAY);
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** "Tue, Jan 19" */
export const formatDay = (date: Date) => dayFormat.format(date);

/** "9 AM" or "6:30 PM" */
export const formatStart = (date: Date) => timeFormat.format(date).replace(":00", "");

/** "6:30 - 7:45 PM", like formatHours but fast enough for every block of a week. */
export const formatBlockHours = (start: Date, end: Date) =>
  timeFormat
    .formatRange(start, end)
    .replace(/\s*\u2013\s*/gu, " - ")
    .replace(/\s/gu, " ");

/** "January 2027", or both months for a week that spans two. `end` is not included. */
export function periodTitle(start: Date, end: Date, month: "long" | "short" = "long") {
  const last = new Date(end.getTime() - 1);
  const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString("en-US", options);
  if (start.getMonth() === last.getMonth()) return format(start, { month, year: "numeric" });
  const sameYear = start.getFullYear() === last.getFullYear();
  const from = format(start, { month: "short", ...(!sameYear && { year: "numeric" }) });
  return `${from} - ${format(last, { month: "short", year: "numeric" })}`;
}

// Google gives all-day events a date without a time, which Date would read as UTC.
const toDate = (value: EventInput["start"]) =>
  new Date(typeof value === "string" && value.length === 10 ? `${value}T00:00` : (value as string));

export const startOf = (event: EventInput) => toDate(event.start);

/** Events that take place at least partly between `start` and `end`. */
export function eventsBetween(events: EventInput[], start: Date, end: Date) {
  return events.filter((event) => {
    const from = startOf(event);
    return from < end && (from >= start || toDate(event.end) > start);
  });
}

/** The first event that starts at or after `date`. */
export function nextEvent(events: EventInput[], date: Date) {
  let next: EventInput | undefined;
  for (const event of events) {
    const start = startOf(event);
    if (start >= date && (!next || start < startOf(next))) next = event;
  }
  return next;
}

/** The distinct colors of each day's events, by Date.toDateString(). */
export function colorsByDay(events: EventInput[]) {
  const days = new Map<string, Set<string>>();
  for (const event of events) {
    const color = (event.extendedProps?.color as string | undefined) ?? NO_ORG_COLOR;
    const day = startOf(event);
    const end = toDate(event.end);
    do {
      const key = day.toDateString();
      days.set(key, (days.get(key) ?? new Set()).add(color));
      day.setHours(24, 0, 0, 0);
    } while (day < end);
  }
  return days;
}
