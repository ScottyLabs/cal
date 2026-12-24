"use client";

import { type ReactNode, type TouchEvent, useMemo, useRef, useState } from "react";
import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import "~/styles/calendar.css";
import { useIsMobile } from "../../hooks/useIsMobile";
import { formatDay, periodTitle } from "../../utils/calendarUtils";
import { addDays, dayKey, daysFrom, fromKey, monthStart, startOfWeek } from "../../utils/days";
import { isVisible } from "../../utils/session";
import Button from "../ui/Button";
import { LoadError } from "../ui/States";
import DayNumber, { isToday, weekday } from "./DayNumber";
import MonthGrid, { Dots } from "./MonthGrid";
import { sessionsOn } from "./placement";
import TimeGrid from "./TimeGrid";

const VIEWS = ["day", "week", "month"] as const;
type View = (typeof VIEWS)[number];

const swipe = { distance: 48, ms: 150 };

/** Moves by a period when a finger goes sideways, and lets the new one slide in. */
function useSwipe(move: (direction: 1 | -1) => void) {
  const from = useRef({ x: 0, y: 0 });
  return {
    onTouchStart: ({ touches }: TouchEvent) => {
      from.current = { x: touches[0]!.clientX, y: touches[0]!.clientY };
    },
    onTouchEnd: ({ changedTouches, currentTarget }: TouchEvent) => {
      const x = changedTouches[0]!.clientX - from.current.x;
      const y = changedTouches[0]!.clientY - from.current.y;
      if (Math.abs(x) < swipe.distance || Math.abs(x) < 2 * Math.abs(y)) return;
      const direction = x < 0 ? 1 : -1;
      move(direction);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      currentTarget.animate(
        [{ opacity: 0, transform: `translateX(${direction * 32}px)` }, { opacity: 1 }],
        { duration: swipe.ms, easing: "ease-out" },
      );
    },
  };
}

/** The first day of class after `day`, for a week with nothing in it. */
function useNextClass(day: Date): Date | undefined {
  const { courses } = useSchedule();
  const after = dayKey(day);
  const first = courses
    .flatMap(({ terms }) => terms.flatMap(({ sections }) => sections.map((s) => s.first_day)))
    .filter((date) => date > after)
    .sort()[0];
  return first ? fromKey(first) : undefined;
}

/** The person's week, one day under a strip of the week on phones, or a month. */
export default function Calendar() {
  const { day: dayInView, goTo, lens, showHelp, selected } = useCalendar();
  const { followed, hidden } = useSchedule();
  const isMobile = useIsMobile();
  const [chosen, setView] = useState<View>("week");
  // A phone has room for one day; its week is the strip.
  const view = isMobile && chosen === "week" ? "day" : chosen;

  const day = useMemo(() => fromKey(dayInView || dayKey(new Date())), [dayInView]);
  const inMonth = view === "month";
  // One day comes with its week, so that moving within the week loads nothing.
  const first = inMonth ? monthStart(day) : startOfWeek(day);
  const days = daysFrom(first, inMonth ? 42 : 7);
  const { sessions, loading, failed, retry } = useSessions(
    dayInView && dayKey(first),
    dayKey(addDays(first, days.length)),
  );

  const visible = useMemo(
    () =>
      sessions.filter((session) =>
        isVisible(session, {
          lens,
          followed,
          hidden,
          showHelp,
          selected: selected ?? undefined,
        }),
      ),
    [sessions, lens, followed, hidden, showHelp, selected],
  );
  const going = useMemo(() => visible.filter((session) => session.going), [visible]);

  const shownDays = view === "day" ? [day] : days;
  const isEmpty = useMemo(() => {
    const [from, to] = [shownDays[0]!, addDays(shownDays.at(-1)!, 1)];
    return !visible.some(
      (s) => Date.parse(s.start) < to.getTime() && Date.parse(s.end) > from.getTime(),
    );
  }, [visible, view, dayInView]);
  const nextClass = useNextClass(shownDays.at(-1)!);

  const step = (direction: 1 | -1, by: View = isMobile && !inMonth ? "week" : view) => {
    if (by === "month") goTo(new Date(day.getFullYear(), day.getMonth() + direction, 1));
    else goTo(addDays(day, direction * (by === "week" ? 7 : 1)));
  };
  const openDay = (date: Date) => {
    goTo(date);
    setView("day");
  };
  const period = isMobile && !inMonth ? "week" : view;
  const swipeStrip = useSwipe((direction) => step(direction));
  const swipeBody = useSwipe((direction) => step(direction, view));

  let body: ReactNode;
  if (failed) {
    body = (
      <div className="px-6">
        <LoadError onRetry={retry}>Could not load your calendar.</LoadError>
      </div>
    );
  } else if (inMonth) {
    body = <MonthGrid days={days} month={day.getMonth()} sessions={visible} onDay={openDay} />;
  } else {
    body = (
      <TimeGrid
        key={view}
        days={shownDays}
        sessions={visible}
        withHeader={!isMobile}
        onDay={openDay}
      />
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 flex-shrink-0 items-center gap-1 px-4 md:h-[72px] md:px-6">
        <Button
          variant="outline"
          className="max-md:order-3 max-md:h-10 md:mr-2"
          onClick={() => goTo(new Date())}
        >
          Today
        </Button>
        {([-1, 1] as const).map((direction) => (
          <Button
            key={direction}
            variant="quiet"
            size="icon"
            className={`max-md:h-11 ${direction < 0 ? "max-md:-ml-2" : ""}`}
            aria-label={`${direction < 0 ? "Previous" : "Next"} ${period}`}
            onClick={() => step(direction)}
          >
            {direction < 0 ? <FiChevronLeft size={18} /> : <FiChevronRight size={18} />}
          </Button>
        ))}
        <h2
          aria-live="polite"
          className="ml-1 flex-1 truncate text-base font-medium md:ml-2 md:text-lg"
        >
          {dayInView &&
            (view !== "week"
              ? periodTitle(day, addDays(day, 1), isMobile ? "short" : "long")
              : periodTitle(first, addDays(first, 7)))}
        </h2>
        <div
          role="group"
          aria-label="View"
          className="flex rounded-lg border border-line p-0.5 max-md:order-4 max-md:ml-1"
        >
          {VIEWS.filter((option) => !isMobile || option !== "week").map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === view}
              className="h-[34px] rounded-md px-3 text-[13px] font-medium capitalize text-muted transition-colors hover:text-ink aria-pressed:bg-fill-strong aria-pressed:text-ink md:h-[30px]"
              onClick={() => setView(option)}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {isMobile && !inMonth && (
        <div className="flex flex-shrink-0 px-2 pb-1.5" {...swipeStrip}>
          {days.map((date) => {
            const isShown = dayKey(date) === dayKey(day);
            return (
              <button
                key={dayKey(date)}
                type="button"
                aria-label={formatDay(date)}
                aria-current={isShown ? "date" : undefined}
                className="flex h-[68px] flex-1 flex-col items-center gap-1 rounded-lg text-xs text-muted"
                onClick={() => goTo(date)}
              >
                {weekday(date)}
                <DayNumber date={date} selected={isShown} className="h-8 min-w-8 text-base" />
                <Dots sessions={sessionsOn(going, date)} />
              </button>
            );
          })}
        </div>
      )}

      <div className="relative min-h-0 flex-1 touch-pan-y" {...swipeBody}>
        {dayInView && body}
        {isEmpty && dayInView && !loading && !failed && (
          <p className="absolute inset-x-0 top-1/3 z-10 mx-auto w-fit rounded-lg bg-surface px-3 py-2 text-center text-sm text-muted">
            {view === "day" && isToday(day) ? "Nothing today." : `Nothing this ${view}.`}{" "}
            {nextClass && (
              <button
                type="button"
                className="font-medium text-accent-text hover:underline max-md:block"
                onClick={() => goTo(nextClass)}
              >
                Classes start {formatDay(nextClass)}
              </button>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
