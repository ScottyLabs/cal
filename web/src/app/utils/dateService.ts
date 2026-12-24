import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";

// meetings.ts relies on these.
dayjs.extend(utc);
dayjs.extend(timezone);

/** Days are Pittsburgh's, wherever the viewer is. */
const CAMPUS_TZ = "America/New_York";

const campusDay = (date?: string) => dayjs(date).tz(CAMPUS_TZ).format("YYYY-MM-DD");

/** Today's date in Pittsburgh. */
export const campusToday = () => dayjs(campusDay());

/** "Today", "Tomorrow" or "Thu, Jan 28". */
export function dayHeading(date: string): string {
  const day = campusDay(date);
  const today = campusToday();
  if (day === today.format("YYYY-MM-DD")) return "Today";
  if (day === today.add(1, "day").format("YYYY-MM-DD")) return "Tomorrow";
  return dayjs(day).format("ddd, MMM D");
}

const zoneName = (date: Date, timeZone?: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName")?.value;

// "Mon, Feb 16, 6:30 - 7:45 PM" in timeZone, plus a zone label when the viewer's zone differs.
export function formatTimeRange(
  startString: string,
  endString: string,
  timeZone?: string,
  isAllDay = false,
): string {
  const start = new Date(startString);
  let end = new Date(endString);
  if (isAllDay) {
    // An all-day event ends at midnight after its last day.
    end = new Date(Math.max(start.getTime(), end.getTime() - 1));
  }
  const range = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(!isAllDay && { hour: "numeric", minute: "2-digit" }),
    timeZone,
  })
    .formatRange(start, end)
    .replace(/\s*\u2013\s*/gu, " - ")
    .replace(/\s/gu, " ");
  const zone = zoneName(end, timeZone);
  return isAllDay || zone === zoneName(end) ? range : `${range} ${zone}`;
}

// The hours of formatTimeRange without the dates: "6:30 - 7:45 PM".
export const formatHours = (start: string, end: string, timeZone?: string) =>
  formatTimeRange(start, end, timeZone).replace(/\w{3}, \w{3} \d{1,2}, /g, "");
