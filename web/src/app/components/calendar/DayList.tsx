import { useEffect } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import "~/styles/calendar.css";
import { useNow } from "../../hooks/useNow";
import { formatLength, formatStart } from "../../utils/calendarUtils";
import { dayKey, timeOn } from "../../utils/days";
import { keyOf, type Session } from "../../utils/session";
import OpenLink from "../OpenLink";
import { agendaOf, type Entry } from "./agenda";
import DayRow, { timeOf } from "./DayRow";
import { fullName } from "./names";
import { useZone } from "./useZone";

export const ROWS =
  "grid grid-cols-[46px_minmax(0,1fr)] gap-y-[3px] max-md:grid-cols-[52px_minmax(0,1fr)]";

/** A list that points at the calendar, until it is gone. */
export function usePointing() {
  const { point } = useCalendar();
  useEffect(() => () => point(), [point]);
}

type FreeProps = { day: Date; entry: Extract<Entry, { kind: "free" }>; isAllDay: boolean };

function FreeRow({ day, entry: { start, end, isLast }, isAllDay }: FreeProps) {
  const text = isAllDay
    ? "Free all day"
    : isLast
      ? "Free for the rest of the day"
      : `Free until ${formatStart(timeOn(day, end))}`;
  return (
    <li className="contents">
      <span className="pt-[9px] text-xs leading-[18px] text-faint">
        {!isAllDay && formatStart(timeOn(day, start))}
      </span>
      <OpenLink
        to={{ kind: "free", day: dayKey(day), start, end }}
        className="free-row flex min-h-9 items-center rounded-[5px] px-2.5 font-medium hover:bg-fill max-md:min-h-11"
      >
        <span className="bg-surface px-1.5 -ml-1.5 rounded-[3px]">{text}</span>
        {!isLast && (
          <span className="ml-auto rounded-[3px] bg-surface px-1.5 text-xs text-faint">
            {formatLength(end - start)}
          </span>
        )}
      </OpenLink>
    </li>
  );
}

/** A day in order of time, with a red line at now. */
export default function DayList({ day, sessions }: { day: Date; sessions: Session[] }) {
  const { followed } = useSchedule();
  const now = useNow();
  const zone = useZone(sessions, day);
  usePointing();
  const { isToday, isFree, allDay, underWay, coming, next } = agendaOf(sessions, day, {
    now,
    followed,
  });

  const isAllFree = isFree && !isToday;
  const toRow = (entry: Entry, i: number, list: Entry[]) => {
    if (entry.kind === "free") {
      return (
        <FreeRow key={`free/${entry.start}`} day={day} entry={entry} isAllDay={isAllFree} />
      );
    }
    const before = list[i - 1];
    return (
      <DayRow
        key={keyOf(entry.sessions[0]!)}
        sessions={entry.sessions}
        time={timeOf(entry.sessions[0]!, day)}
        isSameTime={before?.start === entry.start && !(before.kind === "free" && isAllFree)}
        overlap={entry.overlap}
      />
    );
  };

  if (allDay.length + underWay.length + coming.length === 0) {
    return <p className="text-muted">Nothing {isToday ? "more today" : "listed for this day"}</p>;
  }
  return (
    <>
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
        {isToday && coming.length > 0 && (
          <li className="col-span-2 my-1.5 flex items-center gap-2 text-xs font-semibold leading-[14px] text-now after:h-[1.5px] after:flex-1 after:bg-now">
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
