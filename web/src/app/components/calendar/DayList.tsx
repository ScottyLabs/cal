import { useEffect } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import "~/styles/calendar.css";
import { useNow } from "../../hooks/useNow";
import { formatBlockHours, formatLength } from "../../utils/calendarUtils";
import { dayKey, timeOn } from "../../utils/days";
import { keyOf, type Session } from "../../utils/session";
import OpenLink from "../OpenLink";
import { agendaOf, type Entry } from "./agenda";
import DayRow, { timeOf } from "./DayRow";
import type { Free } from "./free";
import { fullName } from "./names";
import { useZone } from "./useZone";

export const ROWS =
  "relative grid grid-cols-[46px_minmax(0,1fr)] gap-y-[3px] max-md:grid-cols-[50px_minmax(0,1fr)]";

/** A list that points at the calendar, until it is gone. */
export function usePointing() {
  const { point } = useCalendar();
  useEffect(() => () => point(), [point]);
}

/** Free time is what a list leaves open. The keyboard and a screen reader find it here, a mouse in the week. */
function FreeRow({ day, free: { start, end } }: { day: Date; free: Free }) {
  return (
    <li className="sr-only focus-within:not-sr-only focus-within:col-span-2">
      <OpenLink
        to={{ kind: "free", day: dayKey(day), start, end }}
        className="free-row ml-[46px] flex min-h-9 items-center rounded-[5px] px-2.5 font-semibold max-md:ml-[50px]"
      >
        <span className="-ml-1 bg-surface px-1">
          Free {formatBlockHours(timeOn(day, start), timeOn(day, end))}
        </span>
      </OpenLink>
    </li>
  );
}

/** A day in order of time, with a red line at now. */
export default function DayList({ day, sessions }: { day: Date; sessions: Session[] }) {
  const { followed } = useSchedule();
  const now = useNow();
  const { isToday, allDay, underWay, coming, next } = agendaOf(sessions, day, { now, followed });
  const listed = [...underWay, ...coming].flatMap((entry) =>
    entry.kind === "session" ? entry.sessions : [],
  );
  const zone = useZone(listed, day);
  usePointing();

  const toRow = (entry: Entry, i: number, list: Entry[]) => {
    if (entry.kind === "free")
      return <FreeRow key={`free/${entry.start}`} day={day} free={entry} />;
    const before = list
      .slice(0, i)
      .filter(({ kind }) => kind === "session")
      .at(-1);
    return (
      <DayRow
        key={keyOf(entry.sessions[0]!)}
        sessions={entry.sessions}
        time={timeOf(entry.sessions[0]!, day)}
        isSameTime={before?.start === entry.start}
        overlap={entry.overlap}
      />
    );
  };

  const isSomething = coming.some(({ kind }) => kind === "session");
  return (
    <>
      {allDay.length + underWay.length === 0 && !isSomething && (
        <p className="text-[13.5px] leading-5 text-muted">Nothing listed for this day.</p>
      )}
      <ul className={ROWS}>
        {allDay.map((session, i) => (
          <DayRow
            key={keyOf(session)}
            sessions={[session]}
            time={timeOf(session, day)}
            isSameTime={i > 0}
          />
        ))}
        {underWay.map(toRow)}
        {isToday && isSomething && (
          <li className="col-span-2 my-[5px] flex items-center gap-2 text-xs font-[650] leading-[14px] text-now after:h-[1.5px] after:flex-1 after:bg-now">
            Now
            {next && `, ${fullName([next.session])} in ${formatLength(next.minutes)}`}
          </li>
        )}
        {coming.map(toRow)}
      </ul>
      {zone && <p className="mt-4 text-xs text-faint">Times are in your timezone, {zone}</p>}
    </>
  );
}
