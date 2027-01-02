import { useEffect, useLayoutEffect, useRef } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import { useHasPanel } from "../../hooks/useIsMobile";
import { useNow } from "../../hooks/useNow";
import { useOpen } from "../../hooks/useOpen";
import { CAMPUS_TIME } from "../../utils/clock";
import { formatStart } from "../../utils/calendarUtils";
import { dayKey, minutesOn } from "../../utils/days";
import { hasHours, keyOf, type Session, startOf } from "../../utils/session";
import { DatesRow } from "./AcademicDates";
import DayColumn from "./DayColumn";
import DayHead from "./DayHead";
import DraftBlock from "./DraftBlock";
import { HourHeight, useHourHeight } from "./hours";
import { allDayOn } from "./placement";
import { SessionLine } from "./SessionBlock";
import { useZone } from "./useZone";
import { formatHour } from "../../utils/dateService";

const HOURS = Array.from({ length: 23 }, (_, i) => i + 1);
/** Earlier than this is a late night, not a class. */
const DAWN = 4 * 60;
/** So near an hour, the time in red takes the place of its name. */
const NEAR = 18;

type Props = {
  days: Date[];
  /** What is on the calendar. */
  shown: Session[];
  /** With the rest of campus. */
  all: Session[];
  /** Nothing is free before it is known what is on, nor when that failed. */
  isLoading: boolean;
  failed: boolean;
  onDay: (day: Date) => void;
};

/** The hours of one day or a week. */
export default function TimeGrid({ days, shown, all, isLoading, failed, onDay }: Props) {
  const above = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const heightAbove = useRef(0);
  const found = useRef("");
  const { selected } = useCalendar();
  const { open } = useOpen();
  const { freeTimes } = useDraft();
  const hasPanel = useHasPanel();
  const now = useNow();
  const zone = useZone(shown, days[0]!);
  const first = dayKey(days[0]!);
  const allDay = days.map((day) => allDayOn(shown, day));
  const today = days.findIndex((day) => dayKey(day) === dayKey(now));
  const passed = minutesOn(days[Math.max(0, today)]!, now);

  const hourHeight = useHourHeight(scroller, above);

  // Practice can be at 6. Its week begins there.
  const earliest = Math.min(
    ...days.flatMap((day) =>
      shown
        .filter((session) => session.going && hasHours(session))
        .map((session) => minutesOn(day, startOf(session)))
        .filter((minutes) => minutes >= DAWN && minutes < 24 * 60),
    ),
  );
  useEffect(() => {
    const top = (earliest / 60) * hourHeight - NEAR;
    if (!isLoading && top < scroller.current!.scrollTop) scroller.current!.scrollTop = top;
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only for another week, not while someone scrolls
  }, [isLoading, first]);

  // A row of all-day events pushes the hours down. They stay where they were to the eye.
  useLayoutEffect(() => {
    const height = above.current!.offsetHeight;
    if (heightAbove.current) scroller.current!.scrollTop += height - heightAbove.current;
    heightAbove.current = height;
    scroller.current!.style.scrollPaddingTop = `${height}px`;
  });

  // What was opened from a list can be at an hour that is out of sight.
  const wanted = selected ? keyOf(selected) : "";
  useEffect(() => {
    if (found.current === wanted) return;
    const block = wanted && scroller.current!.querySelector("[aria-current]");
    if (block) block.scrollIntoView({ block: "nearest" });
    if (block || !wanted) found.current = wanted;
  }, [wanted, first]);

  return (
    <div className="flex h-full flex-col">
      <div className="relative flex-shrink-0">
        {zone && (
          <span
            title={CAMPUS_TIME}
            className="absolute bottom-1.5 left-0 w-11 text-right text-11 leading-3 text-faint"
          >
            {zone}
          </span>
        )}
        <div className="hours-row">
          {days.map((day) => (
            <DayHead
              key={dayKey(day)}
              day={day}
              now={now}
              sessions={all}
              isShown={hasPanel && !open && days.length > 1}
              onDay={onDay}
            />
          ))}
        </div>
      </div>
      <div
        ref={scroller}
        className={`hours-scroller no-scrollbar ${freeTimes ? "has-shading" : ""}`}
      >
        <div ref={above} className="sticky top-0 z-[11] border-b border-line-strong bg-surface">
          <DatesRow days={days} now={now} onDay={onDay} />
          {allDay.some((list) => list.length > 0) && (
            <div className="hours-row pb-1.5">
              {allDay.map((list, i) => (
                <div key={dayKey(days[i]!)} className="min-w-0 flex-1 space-y-0.5 pl-px pr-0.5">
                  {list.map((session) => (
                    <SessionLine key={keyOf(session)} sessions={[session]} day={days[i]!} />
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
        <HourHeight.Provider value={hourHeight}>
          <div className="relative" style={{ height: 24 * hourHeight }}>
            <div aria-hidden className="absolute inset-0">
              {HOURS.map((hour) => (
                <div key={hour} className="hour" style={{ top: hour * hourHeight }}>
                  {(today < 0 || Math.abs(hour * 60 - passed) > NEAR) && (
                    <span>{formatHour(hour * 60)}</span>
                  )}
                </div>
              ))}
            </div>
            {today >= 0 && (
              <div aria-hidden className="now-line" style={{ top: (passed / 60) * hourHeight }}>
                <b>{formatStart(now).replace(/ .M/, "")}</b>
                <i
                  style={{
                    left: `${(today / days.length) * 100}%`,
                    width: `calc(${100 / days.length}% - 4px)`,
                  }}
                />
              </div>
            )}
            <div key={first} className="hours-row slides h-full">
              {days.map((day) => (
                <DayColumn
                  key={dayKey(day)}
                  day={day}
                  now={now}
                  shown={shown}
                  all={all}
                  isLoading={isLoading}
                  failed={failed}
                  most={days.length > 1 ? 3 : 8}
                  onDay={onDay}
                />
              ))}
            </div>
            <DraftBlock days={days} />
            {today >= 0 && (
              <div
                aria-hidden
                className="now-line is-dot"
                style={{ top: (passed / 60) * hourHeight }}
              >
                <i style={{ marginLeft: `${(today / days.length) * 100}%` }} />
              </div>
            )}
          </div>
        </HourHeight.Provider>
      </div>
    </div>
  );
}
