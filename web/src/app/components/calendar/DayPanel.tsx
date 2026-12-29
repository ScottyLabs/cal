"use client";

import { usePathname } from "next/navigation";
import { useCalendar, type useSessions } from "~/context/CalendarContext";
import { useUpdates } from "~/context/UpdatesContext";
import { useNow } from "../../hooks/useNow";
import { dayName, formatLongDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import PanelBody from "../ui/PanelBody";
import { LoadError, Skeleton } from "../ui/States";
import { DatesOfDay } from "./AcademicDates";
import DayList from "./DayList";
import MissingSections from "./MissingSections";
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

type DayProps = ReturnType<typeof useSessions> & {
  /** YYYY-MM-DD */
  day: string;
  isOwn?: boolean;
};

/** What is on that day, under its name. See DayList. */
export function Day({ day, isOwn, sessions, loading, failed, retry }: DayProps) {
  let list = <DayList day={fromKey(day)} sessions={sessions} isOwn={isOwn} />;
  if (failed) list = <LoadError onRetry={retry}>Couldn't load your calendar.</LoadError>;
  else if (loading) list = <RowsLoading />;
  return (
    <>
      <DatesOfDay day={day} />
      {list}
    </>
  );
}

/** The day in view, hour by hour. On the calendar with what changed above it. */
export default function DayPanel() {
  const { day, isWaitingForDates } = useCalendar();
  const week = useWeek(day);
  const { updates } = useUpdates();
  const now = useNow();
  const isCalendar = usePathname() === "/";
  if (!day || (isCalendar && !updates) || isWaitingForDates) {
    // What is above the day moves it, so nothing of it is there yet.
    return (
      <section aria-label="Day" aria-busy className="arrives px-5 pt-5">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="mb-5 mt-2 h-3.5 w-40" />
        <RowsLoading />
      </section>
    );
  }
  const name = dayName(fromKey(day), now);
  const longDay = formatLongDay(fromKey(day));

  return (
    <section aria-label="Day" className="h-full">
      <PanelBody>
        {isCalendar && <Updates />}
        <h2 className="title">{name}</h2>
        {/* "February 5" under "Friday" */}
        <p className="mb-3.5 mt-[3px] text-muted">{longDay.replace(`${name}, `, "")}</p>
        <MissingSections />
        {/* The calendar says that itself. */}
        {!(isCalendar && week.failed) && <Day day={day} {...week} />}
      </PanelBody>
    </section>
  );
}
