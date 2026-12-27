import { useSessions } from "~/context/CalendarContext";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, fromKey, startOfWeek } from "../../utils/days";

/** What is on in the week of `day` (YYYY-MM-DD), which is loaded whole so that moving within it loads nothing. */
export function useWeek(day: string) {
  const first = startOfWeek(fromKey(day || dayKey(campusNow())));
  return useSessions(day && dayKey(first), dayKey(addDays(first, 7)));
}
