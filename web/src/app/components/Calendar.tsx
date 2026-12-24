"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import type {
  CalendarOptions,
  DatesSetArg,
  DayCellContentArg,
  DayHeaderContentArg,
  EventClickArg,
  EventInput,
} from "@fullcalendar/core";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { useEventState } from "~/context/EventStateContext";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { useUser } from "~/context/UserContext";
import "~/styles/calendar.css";
import { useIsMobile } from "../hooks/useIsMobile";
import type { EventType } from "../types/EventType";
import {
  colorsByDay,
  eventsBetween,
  formatDay,
  nextEvent,
  periodTitle,
  startOf,
} from "../utils/calendarUtils";
import FullCalendarCard from "./FullCalendarCard";
import Button from "./ui/Button";

const MONTH = "dayGridMonth";
const WEEK = "timeGridWeek";
const DAY = "timeGridDay";

const VIEWS = [
  { type: DAY, label: "Day", period: "day" },
  { type: WEEK, label: "Week", period: "week" },
  { type: MONTH, label: "Month", period: "month" },
];

const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "short" });
const isToday = (date: Date) => date.toDateString() === new Date().toDateString();

/** Solid for the selected day, or for today where no day is selected. */
function DayNumber({
  date,
  selected = isToday(date),
  className,
}: {
  date: Date;
  selected?: boolean;
  className: string;
}) {
  const color = selected
    ? "bg-solid text-on-solid"
    : `text-ink ${isToday(date) ? "bg-fill-strong" : ""}`;
  return (
    <span
      className={`flex items-center justify-center rounded-full tabular-nums ${className} ${color}`}
    >
      {date.getDate()}
    </span>
  );
}

function Dots({ colors }: { colors: Iterable<string> }) {
  return (
    <span className="flex h-1.5 gap-0.5">
      {[...colors].slice(0, 4).map((color) => (
        <span key={color} style={{ background: color }} className="h-1.5 w-1.5 rounded-full" />
      ))}
    </span>
  );
}

function DayHeader({ date, text, view }: DayHeaderContentArg) {
  const inMonth = view.type === MONTH;
  return (
    <span className={`flex flex-col items-center gap-0.5 pb-2 ${inMonth ? "md:px-1.5" : ""}`}>
      {/* In a month, `date` is a weekday in UTC and only `text` is right. */}
      <span className="text-xs font-normal text-muted">{inMonth ? text : weekday(date)}</span>
      {!inMonth && <DayNumber date={date} className="h-9 min-w-9 text-[22px] font-normal" />}
    </span>
  );
}

// FullCalendar compares options by identity, so what never changes is defined once.
const OPTIONS: CalendarOptions = {
  plugins: [timeGridPlugin, dayGridPlugin],
  headerToolbar: false,
  height: "100%",
  handleWindowResize: false,
  nowIndicator: true,
  slotDuration: "01:00",
  slotLabelFormat: { hour: "numeric" },
  slotEventOverlap: false,
  scrollTime: "07:40",
  scrollTimeReset: false,
  allDayContent: "",
  fixedWeekCount: false,
  navLinks: true,
  navLinkDayClick: DAY,
  moreLinkClick: DAY,
  moreLinkContent: ({ num }) => `+${num}`,
  eventContent: FullCalendarCard,
  dayHeaderContent: DayHeader,
};

type Props = {
  events: EventInput[];
  /** Opens with this time in view instead of today. */
  date?: string;
};

/** The user's calendar: a week on desktop, one day under a strip of the week on phones. */
export default function Calendar({ events, date }: Props) {
  const { gcalEvents, cmuCalendarId } = useGcalEvents();
  const { openDetails } = useEventState();
  const { loading } = useUser();
  const isMobile = useIsMobile();
  const calendar = useRef<FullCalendar>(null);
  const body = useRef<HTMLDivElement>(null);
  const touch = useRef({ x: 0, y: 0 });
  const [shown, setShown] = useState<{ type: string; start: Date; end: Date }>();

  const api = () => calendar.current!.getApi();
  const view = VIEWS.find(({ type }) => type === shown?.type);
  const inMonth = shown?.type === MONTH;

  const allEvents = useMemo(() => {
    // The CMUCal calendar holds Google's copies of added events. The same event can be on several of the others.
    const google = new Map(
      gcalEvents
        .filter((event) => event.extendedProps.calendarId !== cmuCalendarId)
        .map((event) => [event.id, event]),
    );
    return [...google.values(), ...events];
  }, [gcalEvents, cmuCalendarId, events]);

  const isEmpty = useMemo(
    () => !!shown && !eventsBetween(allEvents, shown.start, shown.end).length,
    [allEvents, shown],
  );
  const next = useMemo(
    () => (isEmpty ? nextEvent(allEvents, shown!.end) : undefined),
    [isEmpty, allEvents, shown],
  );

  const week = useMemo(() => {
    if (!shown) return [];
    const { start } = shown;
    return Array.from(
      { length: 7 },
      (_, i) =>
        new Date(start.getFullYear(), start.getMonth(), start.getDate() - start.getDay() + i),
    );
  }, [shown]);

  const dots = useMemo(
    () => (isMobile ? colorsByDay(allEvents) : undefined),
    [isMobile, allEvents],
  );

  const views = useMemo(
    () => ({
      [MONTH]: {
        dayMaxEvents: true,
        dayCellContent: ({ date: day }: DayCellContentArg) => (
          <>
            <DayNumber date={day} className="h-6 min-w-6 text-[13px]" />
            {dots && <Dots colors={dots.get(day.toDateString()) ?? []} />}
          </>
        ),
      },
      [WEEK]: { eventMaxStack: 3 },
    }),
    [dots],
  );

  // The pane can change size without the window changing.
  useEffect(() => {
    const observer = new ResizeObserver(() => api().updateSize());
    observer.observe(body.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    api().changeView(isMobile ? DAY : WEEK);
  }, [isMobile]);

  const goTo = (day: Date) => {
    const hour = day.getHours();
    api().gotoDate(day);
    // About twelve hours fit on a laptop, and club meetings are in the evening.
    api().scrollToTime({ minutes: Math.min(hour, Math.max(8, hour - 8)) * 60 - 20 });
  };

  useEffect(() => {
    // FullCalendar renders with flushSync, which React does not allow inside an effect.
    if (date) queueMicrotask(() => goTo(new Date(date)));
  }, [date]);

  const handleDatesSet = useCallback(
    ({ view: { type, currentStart, currentEnd } }: DatesSetArg) => {
      setShown({ type, start: currentStart, end: currentEnd });
    },
    [],
  );

  const handleEventClick = ({ event, el }: EventClickArg) => {
    const rect = el.getBoundingClientRect();
    // FullCalendar types extendedProps loosely; these are the props useCalendarEvents sets.
    const { event_id, org_type, event_timezone, ...props } = event.extendedProps as EventType & {
      event_id: number;
    };
    openDetails(
      event_id,
      {
        ...props,
        // Not known for added events; the full event has it.
        ...(org_type && { org_type }),
        id: event_id,
        title: event.title,
        start_datetime: event.start!.toISOString(),
        end_datetime: (event.end ?? event.start!).toISOString(),
        is_all_day: event.allDay,
        // FullCalendar puts all-day events at the viewer's midnight, so they read in the viewer's zone.
        event_timezone: event.allDay ? undefined : event_timezone,
      },
      { x: rect.right, y: rect.top, anchorRect: rect },
    );
  };

  // On phones the strip shows the week, so the arrows and a swipe on the strip move by one.
  const step = (direction: 1 | -1) => {
    if (isMobile && !inMonth) api().incrementDate({ days: 7 * direction });
    else if (direction === 1) api().next();
    else api().prev();
  };

  const onSwipe = (move: (direction: 1 | -1) => void) => ({
    onTouchStart: ({ touches }: TouchEvent) => {
      touch.current = { x: touches[0]!.clientX, y: touches[0]!.clientY };
    },
    onTouchEnd: ({ changedTouches }: TouchEvent) => {
      const x = changedTouches[0]!.clientX - touch.current.x;
      const y = changedTouches[0]!.clientY - touch.current.y;
      if (Math.abs(x) < 48 || Math.abs(x) < 2 * Math.abs(y)) return;
      const direction = x < 0 ? 1 : -1;
      move(direction);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      body.current!.animate(
        [{ opacity: 0, transform: `translateX(${direction * 32}px)` }, { opacity: 1 }],
        { duration: 150, easing: "ease-out" },
      );
    },
  });

  const period = isMobile && !inMonth ? "week" : view?.period;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 flex-shrink-0 items-center gap-1 px-4 md:h-[72px] md:px-6">
        <Button
          variant="outline"
          className="max-md:order-3 max-md:h-10 md:mr-2"
          onClick={() => api().today()}
        >
          Today
        </Button>
        <Button
          variant="quiet"
          size="icon"
          className="max-md:-ml-2 max-md:h-11"
          aria-label={`Previous ${period}`}
          onClick={() => step(-1)}
        >
          <FiChevronLeft size={18} />
        </Button>
        <Button
          variant="quiet"
          size="icon"
          className="max-md:h-11"
          aria-label={`Next ${period}`}
          onClick={() => step(1)}
        >
          <FiChevronRight size={18} />
        </Button>
        <h2
          aria-live="polite"
          className="ml-1 flex-1 truncate text-base font-medium md:ml-2 md:text-lg"
        >
          {shown && periodTitle(shown.start, shown.end, isMobile ? "short" : "long")}
        </h2>
        <div
          role="group"
          aria-label="View"
          className="flex rounded-lg border border-line p-0.5 max-md:order-4 max-md:ml-1"
        >
          {VIEWS.filter(({ type }) => !isMobile || type !== WEEK).map(({ type, label }) => (
            <button
              key={type}
              type="button"
              aria-pressed={type === shown?.type}
              className="h-[34px] rounded-md md:h-[30px] px-3 text-[13px] font-medium text-muted transition-colors hover:text-ink aria-pressed:bg-fill-strong aria-pressed:text-ink"
              onClick={() => api().changeView(type)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {isMobile && !inMonth && (
        <div className="flex flex-shrink-0 px-2 pb-1.5" {...onSwipe(step)}>
          {week.map((day) => (
            <button
              key={day.toDateString()}
              type="button"
              aria-label={formatDay(day)}
              aria-current={day.getTime() === shown!.start.getTime() ? "date" : undefined}
              className="flex h-[68px] flex-1 flex-col items-center gap-1 rounded-lg text-xs text-muted"
              onClick={() => api().gotoDate(day)}
            >
              {weekday(day)}
              <DayNumber
                date={day}
                selected={day.getTime() === shown!.start.getTime()}
                className="h-8 min-w-8 text-base"
              />
              <Dots colors={dots!.get(day.toDateString()) ?? []} />
            </button>
          ))}
        </div>
      )}

      <div
        ref={body}
        className={`relative min-h-0 flex-1 touch-pan-y ${isMobile ? "" : "pl-3"}`}
        {...onSwipe((direction) => (direction === 1 ? api().next() : api().prev()))}
      >
        <FullCalendar
          ref={calendar}
          {...OPTIONS}
          initialView={isMobile ? DAY : WEEK}
          initialDate={date}
          views={views}
          dayHeaders={!isMobile || inMonth}
          eventDisplay={isMobile && inMonth ? "none" : "auto"}
          events={allEvents}
          datesSet={handleDatesSet}
          eventClick={handleEventClick}
        />
        {isEmpty && !loading && allEvents.length > 0 && (
          <p className="absolute left-14 right-2 top-1/3 z-10 mx-auto w-fit rounded-lg bg-surface px-3 py-2 text-center text-sm text-muted">
            {shown!.type === DAY && isToday(shown!.start)
              ? "Nothing today."
              : `Nothing this ${view!.period}.`}{" "}
            {next && (
              <span className="max-md:block">
                Next:{" "}
                <button
                  type="button"
                  className="font-medium text-accent-text hover:underline"
                  onClick={() => goTo(startOf(next))}
                >
                  {next.title}, {formatDay(startOf(next))}
                </button>
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
