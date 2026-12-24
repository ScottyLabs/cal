import { useMemo } from "react";
import { useSessionColor } from "../../hooks/useOrgColors";
import { formatDay } from "../../utils/calendarUtils";
import { dayKey } from "../../utils/days";
import { keyOf, type Session, startOf } from "../../utils/session";
import DayNumber, { weekday } from "./DayNumber";
import SessionBlock from "./SessionBlock";

const FITS = 3;

/** By the day it starts, as dayKey. */
export function byDay(sessions: Session[]) {
  const days = new Map<string, Session[]>();
  for (const session of sessions) {
    const key = dayKey(startOf(session));
    days.set(key, [...(days.get(key) ?? []), session]);
  }
  return days;
}

/** A dot for each course and club of a day. */
export function Dots({ sessions = [] }: { sessions?: Session[] }) {
  const colorOf = useSessionColor();
  const colors = [...new Set(sessions.map(colorOf))].slice(0, 4);
  return (
    <span aria-hidden className="flex h-1.5 gap-0.5">
      {colors.map((color) => (
        <span key={color} style={{ background: color }} className="h-1.5 w-1.5 rounded-full" />
      ))}
    </span>
  );
}

type Props = { days: Date[]; month: number; sessions: Session[]; onDay: (day: Date) => void };

/** Six weeks. What the person goes to comes first in a day; phones have dots in place of names. */
export default function MonthGrid({ days, month, sessions, onDay }: Props) {
  const lists = useMemo(() => byDay(sessions), [sessions]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex">
        {days.slice(0, 7).map((day) => (
          <span
            key={day.getDay()}
            className="flex-1 pb-1.5 text-center text-xs text-muted md:px-2.5 md:text-left"
          >
            {weekday(day)}
          </span>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6 md:border-l md:border-line/75">
        {days.map((day) => {
          const list = [...(lists.get(dayKey(day)) ?? [])].sort(
            (a, b) => Number(b.going) - Number(a.going),
          );
          const shown = list.length > FITS + 1 ? list.slice(0, FITS) : list;
          return (
            <div
              key={dayKey(day)}
              className="relative min-w-0 overflow-hidden border-t border-line/75 md:border-r md:px-1 md:pt-1"
            >
              <button
                type="button"
                aria-label={formatDay(day)}
                className="flex flex-col items-center gap-1 rounded-lg pt-1.5 max-md:absolute max-md:inset-0 md:pt-0"
                onClick={() => onDay(day)}
              >
                <span className={day.getMonth() === month ? "" : "opacity-50"}>
                  <DayNumber date={day} className="h-6 min-w-6 text-[13px]" />
                </span>
                <span className="md:hidden">
                  <Dots sessions={list.filter(({ going }) => going)} />
                </span>
              </button>
              <div className="mt-0.5 max-md:hidden">
                {shown.map((session) => (
                  <SessionBlock key={keyOf(session)} sessions={[session]} shape="line" />
                ))}
                {list.length > shown.length && (
                  <button
                    type="button"
                    className="rounded-md px-1.5 text-xs text-muted hover:bg-fill"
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
