import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";

// meetings.ts relies on these.
dayjs.extend(utc);
dayjs.extend(timezone);

export const zoneName = (date: Date, timeZone?: string) =>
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
    .replaceAll(":00", "")
    .replaceAll(/\s*\u2013\s*/gu, " - ")
    .replaceAll(/\s/gu, " ");
  const zone = zoneName(end, timeZone);
  return isAllDay || zone === zoneName(end) ? range : `${range} ${zone}`;
}

/** The times the calendar shows: on the clock of the person looking, with its name when the event is in another timezone. */
export function formatForViewer(start: string, end: string, timeZone: string, isAllDay = false) {
  const range = formatTimeRange(start, end, undefined, isAllDay);
  const zone = zoneName(new Date(end));
  return isAllDay || zone === zoneName(new Date(end), timeZone) ? range : `${range} ${zone}`;
}

// The hours of formatTimeRange without the dates: "6:30 - 7:45 PM".
export const formatHours = (start: string, end: string, timeZone?: string) =>
  formatTimeRange(start, end, timeZone).replaceAll(/\w{3}, \w{3} \d{1,2}, /g, "");

/** "9 - 9:50 AM", from minutes after midnight. */
export function formatMinutes(start: number, end: number) {
  const clock = (minutes: number) => {
    const hour = Math.floor(minutes / 60) % 24;
    const rest = minutes % 60;
    return {
      time: `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`,
      half: hour < 12 ? "AM" : "PM",
    };
  };
  const [from, to] = [clock(start), clock(end)];
  return `${from.time}${from.half === to.half ? "" : ` ${from.half}`} - ${to.time} ${to.half}`;
}
