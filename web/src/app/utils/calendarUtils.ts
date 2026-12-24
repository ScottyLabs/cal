import type { Session } from "./session";
import type { GCalEvent } from "./types";

/** An event of the person's own Google Calendar. Google gives all-day events a date without a time. */
export function ownSession(event: GCalEvent, index: number): Session {
  const iso = (value: string) => new Date(event.allDay ? `${value}T00:00` : value).toISOString();
  return {
    // Below zero, so that it never meets the id of one of ours.
    event_id: -1 - index,
    day: event.start.slice(0, 10),
    title: event.title || "Untitled event",
    start: iso(event.start),
    end: iso(event.end),
    all_day: !!event.allDay,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    location: event.location ?? "",
    host_id: 0,
    host: "",
    kind: "own",
    repeats: null,
    going: true,
    every: true,
  };
}

const DAY = { weekday: "short", month: "short", day: "numeric" } as const;
const dayFormat = new Intl.DateTimeFormat("en-US", DAY);
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** "Tue, Jan 19" */
export const formatDay = (date: Date) => dayFormat.format(date);

/** "9 AM" or "6:30 PM" */
export const formatStart = (date: Date) =>
  timeFormat.format(date).replace(":00", "").replace(/\s/gu, " ");

/** "6:30 - 8 PM", like formatHours but fast enough for every block of a week. */
export const formatBlockHours = (start: Date, end: Date) =>
  timeFormat
    .formatRange(start, end)
    .replace(/:00/g, "")
    .replace(/\s*\u2013\s*/gu, " - ")
    .replace(/\s/gu, " ")
    // Past midnight it names both dates.
    .replace(/\d+\/\d+\/\d+, /g, "");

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
