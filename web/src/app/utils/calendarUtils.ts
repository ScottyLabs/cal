import { addDays, dayKey } from "./days";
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

/** "Tuesday, January 19" */
export const formatLongDay = (date: Date) =>
  date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

/** "Jan 19" */
export const formatMonthDay = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** "9 AM" or "6:30 PM" */
export const formatStart = (date: Date) =>
  timeFormat.format(date).replace(":00", "").replace(/\s/gu, " ");

/** "6:30 - 8 PM", like formatHours but fast enough for every block of a week. */
export const formatBlockHours = (start: Date, end: Date) =>
  // A range over midnight would have the dates in it.
  dayKey(start) === dayKey(end)
    ? timeFormat
        .formatRange(start, end)
        .replace(/:00/g, "")
        .replace(/\s*\u2013\s*/gu, " - ")
        .replace(/\s/gu, " ")
    : `${formatStart(start)} - ${formatStart(end)}`;

/** "48 min", "1 hr 20 min" */
export const formatLength = (minutes: number) =>
  [
    minutes >= 60 ? `${Math.floor(minutes / 60)} hr` : "",
    minutes % 60 || minutes < 60 ? `${minutes % 60} min` : "",
  ]
    .filter(Boolean)
    .join(" ");

/** "Today", "Tomorrow", or "Thursday". */
export function dayName(date: Date, now: Date) {
  if (dayKey(date) === dayKey(now)) return "Today";
  if (dayKey(date) === dayKey(addDays(now, 1))) return "Tomorrow";
  return date.toLocaleDateString("en-US", { weekday: "long" });
}

/** ["January", "2027"], and both months for a week that spans two. `end` is not included. */
export function periodTitle(start: Date, end: Date): [string, string] {
  const last = addDays(end, -1);
  const year = String(last.getFullYear());
  const month = (date: Date, style: "long" | "short") =>
    date.toLocaleDateString("en-US", { month: style });
  if (start.getMonth() === last.getMonth()) return [month(start, "long"), year];
  const first = `${month(start, "short")}${start.getFullYear() < last.getFullYear() ? ` ${start.getFullYear()}` : ""}`;
  return [`${first} - ${month(last, "short")}`, year];
}
