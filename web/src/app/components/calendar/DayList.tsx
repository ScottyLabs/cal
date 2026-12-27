import { Fragment, useEffect } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import "~/styles/calendar.css";
import { useNow } from "../../hooks/useNow";
import { useWalks } from "../../hooks/useWalks";
import { CAMPUS_TIME } from "../../utils/clock";
import { formatBlockHours, formatLength } from "../../utils/calendarUtils";
import { dayKey, timeOn } from "../../utils/days";
import { keyOf, type Session } from "../../utils/session";
import OpenLink from "../OpenLink";
import { agendaOf, type Entry } from "./agenda";
import DayRow, { timeOf } from "./DayRow";
import type { Free } from "./free";
import { fullName } from "./names";
import { useZone } from "./useZone";

/** Further ahead, how long it is still says nothing that its time does not. */
const SOON = 180;

export const ROWS = "relative grid grid-cols-[50px_minmax(0,1fr)] gap-y-[3px]";

/** A list that points at the calendar, until it is gone. */
export function usePointing() {
  const { point } = useCalendar();
  useEffect(() => () => point(), [point]);
}

/** Free time is what a list leaves open. A finger, the keyboard and a screen reader find it here, a mouse in the week. */
function FreeRow({ day, free: { start, end } }: { day: Date; free: Free }) {
  return (
    <li className="max-md:col-span-2 md:sr-only md:focus-within:not-sr-only md:focus-within:col-span-2">
      <OpenLink
        to={{ kind: "free", day: dayKey(day), start, end }}
        className="free-row ml-[50px] flex min-h-9 items-center rounded px-2.5 font-semibold"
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
  const walks = useWalks(sessions.some(({ going }) => going));
  const { isToday, allDay, underWay, coming, next } = agendaOf(sessions, day, {
    now,
    followed,
    walks,
  });
  const listed = [...underWay, ...coming].flatMap((entry) =>
    entry.kind === "session" ? entry.sessions : [],
  );
  const zone = useZone(listed, day);
  usePointing();

  const toRow = (entry: Entry, i: number, list: Entry[]) => {
    if (entry.kind === "free")
      return <FreeRow key={`free/${entry.start}`} day={day} free={entry} />;
    const before = list.slice(0, i).findLast(({ kind }) => kind === "session");
    const { far } = entry;
    return (
      <Fragment key={keyOf(entry.sessions[0]!)}>
        {far && (
          <li className="col-start-2 px-2.5 py-1 font-medium text-now">
            {`${far.minutes} min walk to ${far.end}, ${far.gap > 0 ? `${far.gap} min break` : "no break"}`}
          </li>
        )}
        <DayRow
          sessions={entry.sessions}
          time={timeOf(entry.sessions[0]!, day)}
          isSameTime={before?.start === entry.start}
          overlap={entry.overlap}
        />
      </Fragment>
    );
  };

  const isSomething = coming.some(({ kind }) => kind === "session");
  return (
    <>
      {allDay.length + underWay.length === 0 && !isSomething && (
        <p className="text-14 leading-5 text-muted">No events</p>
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
          <li className="col-span-2 my-[5px] flex items-center gap-2 text-12 font-semibold leading-[14px] text-now after:h-[1.5px] after:flex-1 after:bg-now">
            {next && next.minutes <= SOON
              ? `${fullName([next.session])} in ${formatLength(next.minutes)}`
              : "Now"}
          </li>
        )}
        {coming.map(toRow)}
      </ul>
      {zone && <p className="mt-4 text-12 text-faint">{CAMPUS_TIME}</p>}
    </>
  );
}
