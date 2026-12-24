import type { CSSProperties } from "react";
import type { EventContentArg } from "@fullcalendar/core";
import { formatBlockHours, formatStart } from "../utils/calendarUtils";
import { NO_ORG_COLOR } from "../utils/orgColors";
import { isPlace } from "./LocationLink";

/** One event on the calendar. calendar.css derives its colors from --org, and hides what does not fit. */
export default function FullCalendarCard({ event, view }: EventContentArg) {
  const { color = NO_ORG_COLOR, location } = event.extendedProps as {
    color?: string;
    location?: string;
  };
  const start = event.start!;
  const hours = event.allDay ? "" : formatBlockHours(start, event.end ?? start);
  const inMonth = view.type === "dayGridMonth";

  return (
    <div
      className="cal-event"
      style={{ "--org": color } as CSSProperties}
      title={[event.title, hours].filter(Boolean).join(", ")}
    >
      <p className="cal-title">{event.title}</p>
      {hours && <p className="cal-time">{inMonth ? formatStart(start) : hours}</p>}
      {!inMonth && location && isPlace(location) && <p className="cal-place">{location}</p>}
    </div>
  );
}
