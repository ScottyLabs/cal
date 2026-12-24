import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatDay } from "../../utils/calendarUtils";
import { zoneName } from "../../utils/dateService";
import { dayKey } from "../../utils/days";
import { keyOf, type Session } from "../../utils/session";
import DayNumber, { isToday, weekday } from "./DayNumber";
import { allDayOn, layoutDay } from "./placement";
import SessionBlock from "./SessionBlock";

const HOURS = Array.from({ length: 23 }, (_, i) => i + 1);
const hourName = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
const minutesNow = () => new Date().getHours() * 60 + new Date().getMinutes();

/** From the top of the grid, whose hours have the height --hour. */
const down = (minutes: number) => `calc(${minutes / 60} * var(--hour))`;

function NowLine() {
  const [minutes, setMinutes] = useState(minutesNow);
  useEffect(() => {
    const timer = setInterval(() => setMinutes(minutesNow()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return <div aria-hidden className="now-line" style={{ top: down(minutes) }} />;
}

function Day({ day, sessions }: { day: Date; sessions: Session[] }) {
  const { blocks, rails } = useMemo(() => layoutDay(sessions, day), [sessions, day]);
  return (
    <div role="group" aria-label={formatDay(day)} className="day-column">
      {isToday(day) && <NowLine />}
      {blocks.map((block) => (
        <SessionBlock
          key={keyOf(block.sessions[0]!)}
          sessions={block.sessions}
          shape="block"
          style={
            {
              top: down(block.start),
              height: down(block.end - block.start),
              "--left": block.left,
              "--width": block.width,
              "--rails": block.rails,
            } as CSSProperties
          }
        />
      ))}
      {rails.map((rail) => (
        <SessionBlock
          key={keyOf(rail.sessions[0]!)}
          sessions={rail.sessions}
          shape="strip"
          style={
            {
              top: down(rail.start),
              height: down(rail.end - rail.start),
              "--lane": rail.lane,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** The name of the person's timezone, when something they see is in another one. */
function useZone(sessions: Session[], day: Date) {
  return useMemo(() => {
    const mine = zoneName(day);
    const zones = new Set(sessions.map(({ timezone }) => timezone));
    return [...zones].some((zone) => zoneName(day, zone) !== mine) ? mine : undefined;
  }, [sessions, day]);
}

type Props = {
  days: Date[];
  sessions: Session[];
  /** Off on phones, where a strip of the week is above. */
  withHeader: boolean;
  onDay: (day: Date) => void;
};

/** The hours of one day or a week. */
export default function TimeGrid({ days, sessions, withHeader, onDay }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const allDay = days.map((day) => allDayOn(sessions, day));
  const zone = useZone(sessions, days[0]!);

  // Opens where the day starts: most classes are after 8.
  useLayoutEffect(() => {
    const element = scroller.current!;
    element.scrollTop = 7.7 * element.querySelector(".hour")!.getBoundingClientRect().height;
  }, []);

  return (
    <div ref={scroller} className="time-grid">
      <div className="time-grid-head">
        {zone && (
          <span
            title="Times are in your timezone"
            className={`block w-12 text-right text-[11px] text-muted ${withHeader ? "absolute bottom-1 left-0" : "py-0.5"}`}
          >
            {zone}
          </span>
        )}
        {withHeader && (
          <div className="time-grid-row">
            {days.map((day) => (
              <button
                key={dayKey(day)}
                type="button"
                aria-label={formatDay(day)}
                className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-lg pb-2 text-xs text-muted"
                onClick={() => onDay(day)}
              >
                {weekday(day)}
                <DayNumber date={day} className="h-9 min-w-9 text-[22px]" />
              </button>
            ))}
          </div>
        )}
        {allDay.some((list) => list.length > 0) && (
          <div className="time-grid-row pb-1.5">
            {allDay.map((list, i) => (
              <div key={dayKey(days[i]!)} className="min-w-0 flex-1 space-y-0.5 px-px">
                {list.map((session) => (
                  <SessionBlock key={keyOf(session)} sessions={[session]} shape="line" />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="time-grid-row time-grid-body">
        <div aria-hidden className="absolute inset-0">
          <div className="hour" />
          {HOURS.map((hour) => (
            <div key={hour} className="hour">
              <span>{hourName(hour)}</span>
            </div>
          ))}
        </div>
        {days.map((day) => (
          <Day key={dayKey(day)} day={day} sessions={sessions} />
        ))}
      </div>
    </div>
  );
}
