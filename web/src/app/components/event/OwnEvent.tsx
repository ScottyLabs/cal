"use client";

import { useCalendar } from "~/context/CalendarContext";
import { formatForViewer } from "../../utils/dateService";

/** Something from the person's Google Calendar, which is changed there. */
export default function OwnEvent() {
  const { selected } = useCalendar();
  if (!selected) return null;
  const { title, start, end, timezone, all_day, location } = selected;
  return (
    <>
      <h2 className="title pr-16">{title}</h2>
      <p className="mt-2 text-muted">{formatForViewer(start, end, timezone, all_day)}</p>
      {location && <p className="break-words text-muted">{location}</p>}
      <p className="mt-4 text-faint">From your Google Calendar</p>
    </>
  );
}
