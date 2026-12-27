"use client";

import { useCalendar } from "~/context/CalendarContext";
import { useUpdates } from "~/context/UpdatesContext";
import { useNow } from "../../hooks/useNow";
import { dayName, formatLongDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import PanelBody from "../ui/PanelBody";
import { LoadError, Skeleton } from "../ui/States";
import { DatesOfDay } from "./AcademicDates";
import DayList from "./DayList";
import Updates from "./Updates";
import { useWeek } from "./useWeek";

/** Rows of a list that is on its way. */
export function RowsLoading() {
  return (
    <div aria-busy className="space-y-[3px]">
      {[0, 1, 2, 3].map((row) => (
        <Skeleton key={row} className="ml-[50px] h-[49px]" />
      ))}
    </div>
  );
}

/** The day in view, hour by hour. */
export default function DayPanel() {
  const { day, isWaitingForDates } = useCalendar();
  const { sessions, loading, failed, retry } = useWeek(day);
  const { updates } = useUpdates();
  const now = useNow();
  if (!day || !updates || isWaitingForDates) {
    // What is above the day moves it, so nothing of it is there yet.
    return (
      <section aria-label="Day" aria-busy className="arrives px-5 pt-5">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="mb-5 mt-2 h-3.5 w-40" />
        <RowsLoading />
      </section>
    );
  }
  const date = fromKey(day);
  const name = dayName(date, now);
  const longDay = formatLongDay(date);

  return (
    <section aria-label="Day" className="h-full">
      <PanelBody>
        <Updates />
        <h2 className="title">{name}</h2>
        {/* "February 5" under "Friday" */}
        <p className="mb-3.5 mt-[3px] text-muted">{longDay.replace(`${name}, `, "")}</p>
        <DatesOfDay day={day} />
        {failed ? (
          <LoadError onRetry={retry}>Couldn't load your calendar.</LoadError>
        ) : loading ? (
          <RowsLoading />
        ) : (
          <DayList day={date} sessions={sessions} />
        )}
      </PanelBody>
    </section>
  );
}
