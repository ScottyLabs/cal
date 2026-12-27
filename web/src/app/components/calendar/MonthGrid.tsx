import { useCalendar } from "~/context/CalendarContext";
import { formatDay } from "../../utils/calendarUtils";
import { dayKey } from "../../utils/days";
import { keyOf, type Session, startOf } from "../../utils/session";
import CampusTime from "../ui/CampusTime";
import { DatesInMonth } from "./AcademicDates";
import DayNumber, { weekday } from "./DayNumber";
import DayShape from "./DayShape";
import { sessionsOn } from "./placement";
import { SessionLine } from "./SessionBlock";

/** Lines in a day. */
const FITS = 4;

/** By the day it starts, as dayKey. */
export function byDay(sessions: Session[]) {
  const days = new Map<string, Session[]>();
  for (const session of sessions) {
    const key = dayKey(startOf(session));
    days.set(key, [...(days.get(key) ?? []), session]);
  }
  return days;
}

type Props = { days: Date[]; month: number; sessions: Session[]; onDay: (day: Date) => void };

/** Six weeks. What the person goes to comes first in a day; phones draw its hours in place of names. */
export default function MonthGrid({ days, month, sessions, onDay }: Props) {
  const { academicDates } = useCalendar();
  return (
    <div className="flex h-full flex-col">
      {/* On a phone it has no times. */}
      <CampusTime className="px-2 pb-1 max-md:hidden" />
      <div className="flex border-b border-line-strong">
        {days.slice(0, 7).map((day) => (
          <span
            key={day.getDay()}
            className="flex-1 pb-1.5 text-center text-12 text-muted md:px-2 md:text-left"
          >
            {weekday(day)}
          </span>
        ))}
      </div>
      <div key={dayKey(days[0]!)} className="slides grid min-h-0 flex-1 grid-cols-7 grid-rows-6">
        {days.map((day) => {
          const list = sessionsOn(sessions, day).sort((a, b) => Number(b.going) - Number(a.going));
          const dates = academicDates.filter((date) => date.day === dayKey(day));
          const room = dates.length > 0 ? FITS - 1 : FITS;
          const shown = list.length > room ? list.slice(0, room - 1) : list;
          return (
            <div
              key={dayKey(day)}
              className="relative min-w-0 overflow-hidden border-b border-line md:border-l md:px-1 md:pt-1 md:[&:nth-child(7n+1)]:border-l-0"
            >
              <button
                type="button"
                aria-label={formatDay(day)}
                className={`flex flex-col items-center rounded pt-1.5 focus-visible:ring-inset max-md:absolute max-md:inset-0 md:px-1 md:pt-0 md:hover:bg-fill ${day.getMonth() === month ? "" : "opacity-50"}`}
                onClick={() => onDay(day)}
              >
                <DayNumber date={day} size="text-15 leading-5" />
                <span className="mt-1 md:hidden">
                  <DayShape day={day} sessions={sessions} />
                </span>
              </button>
              <div className="mt-0.5 space-y-0.5 max-md:hidden">
                {dates.length > 0 && <DatesInMonth dates={dates} />}
                {shown.map((session) => (
                  <SessionLine key={keyOf(session)} sessions={[session]} day={day} />
                ))}
                {list.length > shown.length && (
                  <button
                    type="button"
                    className="rounded px-1.5 text-12 leading-[18px] text-muted hover:bg-fill"
                    onClick={() => onDay(day)}
                  >
                    {list.length - shown.length} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
