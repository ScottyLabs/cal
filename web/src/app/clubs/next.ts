import { dayName, formatDay, formatStart } from "../utils/calendarUtils";
import { campusNow } from "../utils/clock";
import { dayKey, DAYS, fromKey, isThisWeek } from "../utils/days";
import { startsAt } from "../utils/meetings";
import type { ClubListing } from "../utils/types";

type Next = NonNullable<ClubListing["next"]>;

/** "Fridays, 8 PM" for what is every week, or else "Friday, 9 AM". On its day "Today", and "Now" while it is on. */
export function nextOf(next: Next) {
  const start = startsAt(next);
  const now = campusNow();
  const today = fromKey(dayKey(now));
  const isOn = next.is_all_day ? start < today : start <= now;
  const isSoon = isThisWeek(start);
  const time = next.is_all_day ? "" : `, ${formatStart(start)}`;
  let day = isSoon ? dayName(start, now) : formatDay(start);
  if (next.repeats === "weekly" && day !== "Today") day = `${DAYS[start.getDay()]}s`;
  return { isOn, isSoon, text: isOn ? "Now" : `${day}${time}` };
}
