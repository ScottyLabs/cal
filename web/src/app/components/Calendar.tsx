"use client";

import { FC } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import { EventClickArg, EventInput } from "@fullcalendar/core";
import { useGcalEvents } from "../../context/GCalEventsContext";
import { useEventState } from "../../context/EventStateContext";
import "../../styles/calendar.css";
import { useIsMobile } from "../hooks/useIsMobile";
import FullCalendarCard from "./FullCalendarCard";
import { EventType } from "../types/EventType";

type Props = {
  events: EventInput[];
  /** Opens with this time in view instead of this morning. */
  date?: string;
  // setEvents: React.Dispatch<React.SetStateAction<any[]>>;
  // setEventId: (eventId: string) => void;
};

const Calendar: FC<Props> = ({ events, date }) => {
  // Define state with EventInput type
  const { gcalEvents, cmuCalendarId } = useGcalEvents();
  const { openDetails } = useEventState();
  const isMobile = useIsMobile();

  // About twelve hours fit on a laptop, and club meetings are in the evening.
  const firstHour = Math.max(6, (date ? new Date(date).getHours() : 0) - 8);

  const mergedEventsMap = new Map<string, EventInput>();

  // First add gcalEvents (lower priority)
  gcalEvents.forEach((event) => {
    // That calendar holds Google's copies of added events, which are in `events`.
    if (event.extendedProps.calendarId === cmuCalendarId) return;
    // mergedEventsMap.set(event.id as string, event);
    const key = event.id?.toString() || `${event.title}-${String(event.start)}`;
    mergedEventsMap.set(key, event);
  });

  // Then add events (higher priority - will overwrite duplicates)
  events.forEach((event) => {
    // if (event.title === "15210 A") {
    //   console.log(event.title, event.start);
    // }
    const key =
      event.id == null || event.id === ""
        ? `${event.title}-${String(event.start)}`
        : event.id.toString();
    mergedEventsMap.set(key, event);
  });

  const mergedEvents = Array.from(mergedEventsMap.values());

  const handleEventClick = (info: EventClickArg) => {
    const { event, el } = info;
    // FullCalendar types extendedProps loosely; these are the props page.tsx sets.
    const extendedProps = event.extendedProps as Partial<EventType> & { event_id: number };
    const eventId = extendedProps.event_id;

    // What is already known, shown while the full event loads
    const eventData: Partial<EventType> = {
      id: eventId,
      title: event.title,
      start_datetime: event.start?.toISOString() ?? "",
      end_datetime: (event.end ?? event.start)?.toISOString() ?? "",
      is_all_day: event.allDay,
      // FullCalendar puts all-day events at the viewer's midnight, so they read in the viewer's zone.
      event_timezone: event.allDay ? undefined : extendedProps.event_timezone,
      org: extendedProps.org,
      location: extendedProps.location ?? "",
      description: extendedProps.description ?? "",
      source_url: extendedProps.source_url,
      org_id: extendedProps.org_id,
      category_id: extendedProps.category_id,
    };

    // Get position of clicked event for popover placement
    const rect = el.getBoundingClientRect();
    const position = {
      x: rect.right + 8, // 8px gap from event
      y: rect.top,
      anchorRect: rect,
    };

    openDetails(eventId, eventData as EventType, position);
  };

  return (
    <div className={isMobile ? "dark:text-gray-300 h-full" : "p-8 dark:text-gray-300 h-full"}>
      <FullCalendar
        key={date}
        initialDate={date}
        scrollTime={`${firstHour}:00`}
        plugins={[dayGridPlugin, timeGridPlugin]}
        initialView="timeGridWeek"
        headerToolbar={{
          left: "today prev,next",
          center: "title",
          right: "dayGridMonth,timeGridWeek,timeGridDay",
        }}
        // events={events}
        events={mergedEvents}
        eventDisplay="block"
        moreLinkClick="day"
        moreLinkContent={({ num, text }) => (isMobile ? `+${num}` : text)}
        views={{
          dayGridMonth: {
            dayMaxEvents: true,
            eventTimeFormat: {
              hour: "numeric",
              minute: "2-digit",
              omitZeroMinute: true,
              meridiem: "narrow",
            },
          },
        }}
        eventClick={handleEventClick}
        eventContent={FullCalendarCard}
        eventTimeFormat={{ hour: "numeric", minute: "2-digit", meridiem: "short" }}
        // height="auto" height={600}
        height="100%"
        // eventClassNames="text-sm font-semibold p-1 rounded-md"
      />
    </div>
  );
};

export default Calendar;
