import { campusNow } from "../../utils/clock";
/** "Mon" over "8", or over "Mar 8" when it is more than a week away. */
export function dayLabel(date: Date, now = campusNow()) {
  const isSoon = Math.abs(date.getTime() - now.getTime()) < 7 * 24 * 3600_000;
  const format = (options: Intl.DateTimeFormatOptions) => date.toLocaleDateString("en-US", options);
  const day = isSoon ? format({ day: "numeric" }) : format({ month: "short", day: "numeric" });
  return `${format({ weekday: "short" })}\n${day}`;
}
