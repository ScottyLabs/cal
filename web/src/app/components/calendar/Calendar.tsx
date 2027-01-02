"use client";

import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { SEMESTER, useSchedule } from "~/context/ScheduleContext";
import { useUpdates } from "~/context/UpdatesContext";
import "~/styles/calendar.css";
import { useHasPanel, useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { memory } from "../../hooks/useRemembered";
import { dayName, formatDay, formatMonthDay, periodTitle } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, daysFrom, fromKey, monthStart, startOfWeek } from "../../utils/days";
import { useIsFilling, useSetup } from "../../utils/setup";
import { onMainCampus } from "../../utils/sections";
import {
  endOf,
  overAt,
  isHeldBy,
  isSkipped,
  isVisible,
  keyOf,
  type Session,
  startOf,
} from "../../utils/session";
import { CALENDAR_VIEW } from "../frame/places";
import { LoadError } from "../ui/States";
import { DatesOfDay } from "./AcademicDates";
import CalendarBar, { PhoneBar, type View } from "./CalendarBar";
import DayList from "./DayList";
import { RowsLoading } from "./DayPanel";
import MonthGrid from "./MonthGrid";
import { isOpenHelp } from "./placement";
import TimeGrid from "./TimeGrid";
import MissingSections from "./MissingSections";
import Updates from "./Updates";
import { useSwipe } from "./useSwipe";
import DayPoster from "../day/DayPoster";
import WeekStrip from "./WeekStrip";
import { textLink } from "../ui/links";

/** The first day of class after `day`, for a week with nothing in it. */
function useNextClass(day: Date): Date | undefined {
  const { courses } = useSchedule();
  const after = dayKey(day);
  const first = courses
    .flatMap(({ terms }) =>
      terms.flatMap(({ sections, chosen }) => {
        const own = sections.filter(({ name }) => chosen.includes(name));
        return own.length > 0 ? own : onMainCampus(sections);
      }),
    )
    .map(({ first_day }) => first_day)
    .filter((date) => date > after)
    .sort()[0];
  return first ? fromKey(first) : undefined;
}

/** Which way the calendar last went: 1 is to a later day. */
function useDirection(day: string) {
  const [last, setLast] = useState({ day, direction: 0 });
  if (last.day !== day) {
    const direction = day > last.day ? 1 : -1;
    setLast({ day, direction: last.day ? direction : 0 });
  }
  return last.direction;
}

/** So that a reload and a bookmark come back to it, in the same semester. */
function useDayInAddress(day: string, semester: number | null) {
  const params = useSearchParams();
  useEffect(() => {
    if (!day) return;
    const url = new URL(window.location.href);
    if (day === dayKey(campusNow())) url.searchParams.delete("day");
    else url.searchParams.set("day", day);
    if (semester === null) url.searchParams.delete(SEMESTER);
    else url.searchParams.set(SEMESTER, String(semester));
    if (url.href !== window.location.href)
      window.history.replaceState(window.history.state, "", url);
  }, [day, semester, params]);
}

/** In the address, so that Back goes from a month to the week it came from, and from a day to its month. */
function useView() {
  const param = useSearchParams().get("view");
  const view: View = param === "day" || param === "month" ? param : "week";
  useEffect(() => {
    memory.set(CALENDAR_VIEW, view);
  }, [view]);
  const setView = (next: View) => {
    const url = new URL(window.location.href);
    if (next === "week") url.searchParams.delete("view");
    else url.searchParams.set("view", next);
    window.history.pushState(null, "", url);
  };
  return [view, setView] as const;
}

/** The person's week, a day in order of time on phones, or a month. */
export default function Calendar() {
  const { day: inView, goTo, host, selected, isWaitingForDates, academicDates } = useCalendar();
  const { followed, courses, term, chosenId, loading: isStarting } = useSchedule();
  const { step: setupStep, go: setUp } = useSetup();
  const { updates } = useUpdates();
  const { open, show, close } = useOpen();
  const isPhone = useIsMobile();
  const hasPanel = useHasPanel();
  const [chosen, setView] = useView();
  const view = isPhone && chosen === "week" ? "day" : chosen;
  // Without a panel to say what is on, the day itself does.
  const isList = view === "day" && !hasPanel;
  const direction = useDirection(inView);
  const isFilling = useIsFilling();

  const day = useMemo(() => fromKey(inView || dayKey(campusNow())), [inView]);
  useDayInAddress(inView, chosenId);
  // One day comes with its week, so that moving within the week loads nothing.
  const first = view === "month" ? monthStart(day) : startOfWeek(day);
  const days = daysFrom(first, view === "month" ? 42 : 7);
  const { sessions, loading, failed, retry } = useSessions(
    inView && dayKey(first),
    dayKey(addDays(first, days.length)),
  );
  const visible = useMemo(() => {
    const classes = sessions.filter(({ kind, going }) => kind === "class" && going);
    const campuses = new Set(classes.map(({ campus }) => campus));
    const view = { followed, host, campuses, selected };
    return sessions.filter((session) => isVisible(session, view) || isSkipped(session, sessions));
  }, [sessions, followed, host, selected]);
  const openKind = open?.kind;
  const shown = useMemo(() => {
    // Office hours are on most days. They step aside for free time, for another course, and in a month.
    const isAside = (session: Session) => {
      if (!isOpenHelp(session) || (selected && keyOf(selected) === keyOf(session))) return false;
      if (openKind === "free") return true;
      if (openKind !== "course" && view !== "month") return false;
      return !isHeldBy(session, host);
    };
    return visible.filter((session) => !isAside(session));
  }, [visible, host, selected, openKind, view]);

  // The strip above a list shows the week of its day.
  const daysShown = view === "day" && !isList ? [day] : days;
  const isShown = (session: Session) =>
    startOf(session) < addDays(daysShown.at(-1)!, 1) && endOf(session) > daysShown[0]!;
  const isEmpty = !visible.some(isShown);
  // The rest of campus, whose logos are under the dates.
  const others = sessions.filter((session) => session.kind === "event" && isShown(session));
  const now = campusNow();
  const isNow = daysShown.some((day) => dayKey(day) === dayKey(now));
  const toCome = isNow ? others.filter((session) => overAt(session) > now).length : 0;
  const nextClass = useNextClass(daysShown.at(-1)!);

  const step = (by: View) => (way: 1 | -1) => {
    if (by === "month") goTo(new Date(day.getFullYear(), day.getMonth() + way, 1));
    else goTo(addDays(day, way * (by === "week" ? 7 : 1)));
  };
  const swipe = useSwipe(step(view));
  const openDay = (date: Date) => {
    goTo(date);
    setView("day");
  };
  /** Beside the calendar, in place of what is open. */
  const showDay = (date: Date) => {
    if (!hasPanel) return openDay(date);
    goTo(date);
    if (open) close();
  };

  if (!inView) return null;

  const error = failed && <LoadError onRetry={retry}>Couldn't load your calendar.</LoadError>;
  let body: ReactNode;
  if (view === "month") {
    body = <MonthGrid days={days} month={day.getMonth()} sessions={shown} onDay={openDay} />;
  } else if (isList) {
    body = (
      <div
        key={inView}
        className="relative slides h-full overflow-y-auto px-[18px] pb-10 no-scrollbar"
      >
        <DayPoster
          day={inView}
          sessions={sessions}
          isLoading={loading || failed}
          className="-mx-[18px] mb-3 !w-[calc(100%+36px)]"
        />
        <div className="mx-auto max-w-[640px]">
          {updates && (
            <>
              <Updates />
              <MissingSections />
              <DatesOfDay day={inView} />
            </>
          )}
          {error ||
            (loading || !updates ? <RowsLoading /> : <DayList day={day} sessions={sessions} />)}
        </div>
      </div>
    );
  } else {
    body = (
      <TimeGrid
        days={view === "day" ? [day] : days}
        // What is above the hours comes at once.
        shown={isWaitingForDates ? [] : shown}
        all={sessions}
        isLoading={loading || isWaitingForDates}
        failed={failed}
        onDay={showDay}
      />
    );
  }

  // What the university has then stands above it, such as finals.
  const isSaid =
    others.length === 0 &&
    academicDates.some(({ day }) => daysShown.some((shown) => dayKey(shown) === day));
  const nothing = isEmpty && !loading && !isStarting && !failed && (
    <p className="mx-auto flex w-fit flex-wrap justify-center gap-x-3 gap-y-1 rounded-control bg-surface px-3 py-2 text-muted empty:hidden">
      {!isSaid &&
        `${others.length > 0 ? "Nothing on your calendar" : "No events"} this ${isList ? "week" : view}`}
      {nextClass && (
        <button type="button" className={textLink} onClick={() => goTo(nextClass)}>
          Classes start {formatDay(nextClass)}
        </button>
      )}
      {courses.length === 0 && !setupStep && (
        <button type="button" className={textLink} onClick={() => setUp("add")}>
          Add your courses
        </button>
      )}
      {toCome > 0 && (
        <Link href="/events" className={textLink}>
          See {toCome === 1 ? "1 event" : `${toCome} events`} on campus
        </Link>
      )}
    </p>
  );

  const Bar = isPhone ? PhoneBar : CalendarBar;
  let title = periodTitle(day, addDays(day, 1));
  if (isList) title = [dayName(day, campusNow()), formatMonthDay(day)];
  if (view === "week") title = periodTitle(first, addDays(first, 7));

  return (
    <div
      className={`calendar flex h-full flex-col overflow-hidden ${isFilling ? "fills-in" : ""}`}
      style={{ "--direction": direction } as CSSProperties}
    >
      <Bar
        title={title}
        view={view}
        views={["day", "week", "month"]}
        isToday={inView === dayKey(campusNow())}
        onView={setView}
        onStep={step(view)}
        onToday={() => goTo(campusNow())}
        semester={chosenId === null ? undefined : term}
        onUpdates={
          !isList && !hasPanel && updates?.length
            ? () => (isPhone ? setView("day") : show({ kind: "day" }))
            : undefined
        }
      />
      {isList && (
        <WeekStrip
          days={days}
          day={inView}
          sessions={sessions}
          onDay={goTo}
          onWeek={step("week")}
        />
      )}
      {isList && nothing}
      <div className="relative min-h-0 flex-1 touch-pan-y" {...swipe}>
        {body}
        {!isList && (error || nothing) && (
          // Between the numbers of the days in a month.
          <div
            className={`pointer-events-none absolute inset-x-0 z-10 ${view === "month" ? "top-[43%]" : "top-1/3"} [&>*]:pointer-events-auto`}
          >
            {error ? (
              <div className="mx-auto w-fit rounded-control bg-surface px-3 text-center">
                {error}
              </div>
            ) : (
              nothing
            )}
          </div>
        )}
      </div>
    </div>
  );
}
