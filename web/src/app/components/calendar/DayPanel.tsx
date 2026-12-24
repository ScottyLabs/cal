"use client";

import { useCalendar } from "~/context/CalendarContext";
import { useNow } from "../../hooks/useNow";
import { dayName, formatLongDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { LoadError, Skeleton } from "../ui/States";
import DayList from "./DayList";
import { useWeek } from "./useWeek";

/** Rows of a list that is on its way. */
export function RowsLoading() {
  return (
    <div aria-busy className="space-y-2">
      {[0, 1, 2, 3].map((row) => (
        <Skeleton key={row} className="ml-[46px] h-11" />
      ))}
    </div>
  );
}

/** The day in view, hour by hour. */
export default function DayPanel() {
  const { day } = useCalendar();
  const { sessions, loading, failed, retry } = useWeek(day);
  const now = useNow();
  if (!day) return null;
  const date = fromKey(day);

  return (
    <section aria-label="Day" className="px-5 pb-7 pt-4">
      <h2 className="title">{dayName(date, now)}</h2>
      <p className="mb-3.5 mt-[3px] text-muted">{formatLongDay(date)}</p>
      {failed ? (
        <LoadError onRetry={retry}>Could not load this day.</LoadError>
      ) : loading ? (
        <RowsLoading />
      ) : (
        <DayList day={date} sessions={sessions} />
      )}
    </section>
  );
}
