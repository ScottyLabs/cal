import { dayName, formatDay, formatMonthDay, formatStart } from "../utils/calendarUtils";
import { campusNow } from "../utils/clock";
import { addDays, dayKey, DAYS, fromKey, isThisWeek } from "../utils/days";
import { startsAt } from "../utils/meetings";
import type { ClubListing } from "../utils/types";

type Next = NonNullable<ClubListing["next"]>;

/** "Fridays, 8 PM" for what is every week, or else "Friday, 9 AM, Site visit". While it is on, "Now", and on its day "Today". */
export function nextOf(next: Next) {
  const start = startsAt(next);
  const now = campusNow();
  const today = fromKey(dayKey(now));
  const isOn = next.is_all_day ? start < today : start <= now;
  const isWeekly = next.repeats === "weekly";
  const isSoon = isThisWeek(start);
  const isNear = isOn || start < addDays(today, 1);
  const time = next.is_all_day ? "" : `, ${formatStart(start)}`;
  const day = isSoon ? dayName(start, now) : formatDay(start);
  const when = isOn ? "Now" : `${day}${time}`;
  let text = `${when}, ${isWeekly ? "every week" : next.title}`;
  if (isWeekly && !isNear) {
    text = `${DAYS[start.getDay()]}s${time}${isSoon ? "" : `, from ${formatMonthDay(start)}`}`;
  }
  return { isOn, isSoon, text };
}
