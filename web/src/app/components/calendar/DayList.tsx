import { Fragment, useEffect } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import "~/styles/calendar.css";
import { useKnowsWhenFree } from "../../hooks/useWhenFree";
import { useNow } from "../../hooks/useNow";
import { useWalks } from "../../hooks/useWalks";
import { CAMPUS_TIME } from "../../utils/clock";
import { formatBlockHours, formatLength } from "../../utils/calendarUtils";
import { dayKey, minutesOn, timeOn } from "../../utils/days";
import { keyOf, saidYes, type Session } from "../../utils/session";
import OpenLink from "../OpenLink";
import Row from "../ui/Row";
import { agendaOf, type Entry } from "./agenda";
import DayRow, { timeOf } from "./DayRow";
import { DAY, fitting, type Free, wholly } from "./free";
import { fullName } from "./names";
import { useZone } from "./useZone";
import { formatHour } from "../../utils/dateService";
import { point } from "../../hooks/usePointed";

/** Further ahead, how long it is still says nothing that its time does not. */
const SOON = 180;

/** A list that points at the calendar, until it is gone. */
export function usePointing() {
  useEffect(() => () => point(), []);
}

/** Free time is what a list leaves open. A finger, the keyboard and a screen reader find it here, a mouse in the week. */
function FreeRow({ day, free: { start, end } }: { day: Date; free: Free }) {
  return (
    <li className="md:sr-only md:focus-within:not-sr-only">
      <OpenLink
        to={{ kind: "free", day: dayKey(day), start, end }}
        className="free-row ml-[50px] flex min-h-9 items-center rounded px-2.5 max-md:min-h-10 font-semibold"
      >
        <span className="-ml-1 bg-surface px-1">
          Free {formatBlockHours(timeOn(day, start), timeOn(day, end))}
        </span>
      </OpenLink>
    </li>
  );
}

type FreeProps = {
  day: Date;
  free: Free;
  sessions: Session[];
  /** Nothing else is on that day. */ isAll: boolean;
};

/** The same where no week is beside the list, with how many events fit. */
function OwnFreeRow({ day, free, sessions, isAll }: FreeProps) {
  const { followed } = useSchedule();
  const count = wholly(fitting(sessions, day, free, followed), sessions).length;
  let title = `Free until ${formatHour(free.end)}`;
  if (free.end === DAY.end) title = "Free for the rest of the day";
  if (isAll && free.start === DAY.start && free.end === DAY.end) title = "Free all day";
  return (
    <Row
      isFree
      when={title !== "Free all day" && <span className="text-ink">{formatHour(free.start)}</span>}
      title={title}
      to={{ kind: "free", day: dayKey(day), ...free }}
    >
      {count > 0 && (count === 1 ? "1 event fits" : `${count} events fit`)}
    </Row>
  );
}

type Props = {
  day: Date;
  sessions: Session[];
  /** Only what the person goes to and their free time, beside a list of all that is on. */
  isOwn?: boolean;
};

/** A day in order of time. Under a red line at now is what is on, then what comes. */
export default function DayList({ day, sessions, isOwn = false }: Props) {
  const { followed } = useSchedule();
  const knowsWhenFree = useKnowsWhenFree();
  const now = useNow();
  const walks = useWalks(sessions.some(({ going }) => going));
  const { isToday, allDay, underWay, coming, next } = agendaOf(
    isOwn ? sessions.filter(saidYes) : sessions,
    day,
    { now, followed, walks },
  );
  const listed = [...underWay, ...coming].flatMap((entry) =>
    entry.kind === "session" ? entry.sessions : [],
  );
  const zone = useZone(listed, day);
  usePointing();

  const toRow = (entry: Entry, _: number, list: Entry[]) => {
    if (entry.kind === "free") {
      const { start, end } = entry;
      const free = { day, free: { start, end } };
      if (!knowsWhenFree) return null;
      if (!isOwn) {
        const isSaid = isToday
          ? start <= minutesOn(day, now) + 30
          : start === DAY.start && end === DAY.end;
        return isSaid ? null : <FreeRow key={`free/${start}`} {...free} />;
      }
      const isAll = list.length + underWay.length === 1;
      return <OwnFreeRow key={`free/${start}`} {...free} sessions={sessions} isAll={isAll} />;
    }
    const { far } = entry;
    return (
      <Fragment key={keyOf(entry.sessions[0]!)}>
        {far && (
          <li className="ml-[50px] px-2.5 py-1 font-medium text-now">
            {`${far.minutes} min walk to ${far.end}, ${far.gap > 0 ? `${far.gap} min break` : "no break"}`}
          </li>
        )}
        <DayRow
          sessions={entry.sessions}
          time={timeOf(entry.sessions[0]!, day)}
          overlap={entry.overlap}
        />
      </Fragment>
    );
  };

  const soon = next && next.minutes <= SOON ? next : undefined;
  const isSomething = coming.some(({ kind }) => kind === "session");
  return (
    <>
      {allDay.length + underWay.length === 0 && !isSomething && !isOwn && (
        <p className="text-14 leading-5 text-muted">No events</p>
      )}
      <ul className="space-y-[3px]">
        {allDay.map((session) => (
          <DayRow key={keyOf(session)} sessions={[session]} time={timeOf(session, day)} />
        ))}
        {isToday && (underWay.length > 0 || isSomething) && !isOwn && (
          <li className="!my-2 flex items-center gap-2 text-12 font-semibold leading-[14px] text-now after:h-[1.5px] after:flex-1 after:bg-now">
            {[
              "Now",
              soon && `${fullName([soon.session])} in ${formatLength(soon.minutes)}`,
              // Too long a one has a line of its own.
              soon?.walk && !soon.walk.isTooFar && `${soon.walk.minutes} min walk`,
            ]
              .filter(Boolean)
              .join(", ")}
          </li>
        )}
        {underWay.map(toRow)}
        {coming.map(toRow)}
      </ul>
      {zone && <p className="mt-4 text-12 text-faint">{CAMPUS_TIME}</p>}
    </>
  );
}
