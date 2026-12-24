import { formatDay } from "./calendarUtils";
import { addDays, dayKey, fromKey } from "./days";

const weekdayFormat = new Intl.DateTimeFormat("en-US", { weekday: "long" });

/** Whether it is in the seven days from today. */
export const isThisWeek = (date: Date) => date < addDays(fromKey(dayKey(new Date())), 7);

/** "Today", "Tomorrow" or "Saturday", and "Sat, Mar 6" from a week on. */
export function dayName(date: Date) {
  const now = new Date();
  if (dayKey(date) === dayKey(now)) return "Today";
  if (dayKey(date) === dayKey(addDays(now, 1))) return "Tomorrow";
  return isThisWeek(date) ? weekdayFormat.format(date) : formatDay(date);
}
