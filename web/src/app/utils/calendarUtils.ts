import { deviceZone, instantAt } from "./clock";
import { addDays, dayKey } from "./days";
import { hash } from "./helpers";
import type { Session } from "./session";
import type { GCalEvent } from "./types";

/** An event of the person's own Google Calendar. Google gives all-day events a date without a time. */
export function ownSession(event: GCalEvent): Session {
  const iso = (value: string) => (event.allDay ? instantAt(value) : value);
  return {
    // Below zero, so that it never meets the id of one of ours, and always the same.
    event_id: -1 - hash(event.id),
    day: event.start.slice(0, 10),
    title: event.title || "Untitled event",
    start: iso(event.start),
    end: iso(event.end),
    all_day: !!event.allDay,
    timezone: deviceZone(),
    location: event.location ?? "",
    link: event.link,
    host_id: 0,
    host: "",
    kind: "own",
    repeats: event.repeats ? "other" : null,
    // What is only there to know about does not take their time.
    going: event.busy,
    every: event.busy,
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
  timeFormat.format(date).replace(":00", "").replaceAll(/\s/gu, " ");

/** Keeps "10 PM" on one line, for a time at the end of a sentence. */
export const unbroken = (text: string) => text.replaceAll(/ ([AP]M)\b/g, "\u00A0$1");

/** "6:30 - 8 PM", fast enough for every block of a week. */
export const formatBlockHours = (start: Date, end: Date) =>
  timeFormat
    .formatRange(start, end)
    .replaceAll(":00", "")
    .replaceAll(/\s*\u2013\s*/gu, " - ")
    .replaceAll(/\s/gu, " ")
    // Past midnight it names both dates.
    .replaceAll(/\d+\/\d+\/\d+, /g, "");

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

/** ["January", "2027"], and both months and years for a week that spans two. `end` is not included. */
export function periodTitle(start: Date, end: Date): [string, string] {
  const last = addDays(end, -1);
  const years = [...new Set([start.getFullYear(), last.getFullYear()])].join(" - ");
  const month = (date: Date, style: "long" | "short") =>
    date.toLocaleDateString("en-US", { month: style });
  if (start.getMonth() === last.getMonth()) return [month(start, "long"), years];
  return [`${month(start, "short")} - ${month(last, "short")}`, years];
}
