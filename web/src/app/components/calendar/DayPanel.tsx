"use client";

import { useCalendar } from "~/context/CalendarContext";
import { formatDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";

/** The day in view, hour by hour. */
export default function DayPanel() {
  const { day } = useCalendar();
  return (
    <section aria-label="Day" className="px-5 pt-4">
      <h2 className="title">{day && formatDay(fromKey(day))}</h2>
    </section>
  );
}
