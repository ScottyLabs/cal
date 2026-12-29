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

/** ["6:30", "PM"], from minutes after midnight. */
function clockAt(minutes: number) {
  const hour = Math.floor(minutes / 60) % 24;
  const rest = minutes % 60;
  const time = `${hour % 12 || 12}${rest ? `:${String(rest).padStart(2, "0")}` : ""}`;
  return [time, hour < 12 ? "AM" : "PM"];
}

/** "9 AM", also for an hour that a day in March does not have. */
export const formatHour = (minutes: number) => clockAt(minutes).join(" ");

/** "9 - 9:50 AM", from minutes after midnight. */
export function formatMinutes(start: number, end: number) {
  const [[from, half], [to, lastHalf]] = [clockAt(start), clockAt(end)];
  return `${from}${half === lastHalf ? "" : ` ${half}`} - ${to} ${lastHalf}`;
}
