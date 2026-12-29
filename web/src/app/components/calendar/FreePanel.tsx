"use client";

import { useDraft } from "~/context/DraftContext";
import { useSchedule } from "~/context/ScheduleContext";
import { formatBlockHours, formatLength, formatLongDay } from "../../utils/calendarUtils";
import { fromKey, timeOn } from "../../utils/days";
import { keyOf, overlapOf, type Session } from "../../utils/session";
import Button from "../ui/Button";
import Part from "../ui/Part";
import { LoadError } from "../ui/States";
import { usePointing } from "./DayList";
import { RowsLoading } from "./DayPanel";
import DayRow, { isSameHours, timeOf } from "./DayRow";
import { fitting, type Free, wholly } from "./free";
import { useWeek } from "./useWeek";

/** What is on while the person is free: events that fit first, each part in order of time. */
export default function FreePanel({ day, start, end }: Free & { day: string }) {
  const { followed } = useSchedule();
  const { place } = useDraft();
  const { sessions, loading, failed, retry } = useWeek(day);
  usePointing();
  const date = fromKey(day);
  const found = fitting(sessions, date, { start, end }, followed);
  const events = wholly(found, sessions);
  const others = found.filter((session) => !events.includes(session));
  const of = (kind: Session["kind"]) => others.filter((session) => session.kind === kind);

  const rows = (list: Session[]) => (
    <ul className="space-y-[3px]">
      {list.map((session, i) => (
        <DayRow
          key={keyOf(session)}
          sessions={[session]}
          time={timeOf(session, date)}
          isSameTime={i > 0 && isSameHours([session], [list[i - 1]!])}
          overlap={overlapOf(session, sessions)}
        />
      ))}
    </ul>
  );
  const parts = [
    { title: undefined, list: events },
    { title: "Office hours and tutoring", list: of("help") },
    { title: "Overlaps your schedule", list: of("event") },
    { title: "Other sections of your courses", list: of("class") },
  ].filter(({ list }) => list.length > 0);

  return (
    <div>
      <h2 className="title pr-10">
        Free {formatBlockHours(timeOn(date, start), timeOn(date, end))}
      </h2>
      <p className="mb-3.5 mt-[3px] text-muted">
        {formatLongDay(date)}, {formatLength(end - start)}
      </p>
      {failed ? (
        <LoadError onRetry={retry}>Couldn't load events.</LoadError>
      ) : loading ? (
        <RowsLoading />
      ) : found.length > 0 ? (
        <div>
          {parts.map(({ title, list }) => (
            <Part key={title ?? ""} title={title}>
              {rows(list)}
            </Part>
          ))}
        </div>
      ) : (
        <p className="text-14 leading-5 text-muted">No events at this time</p>
      )}
      <Button
        variant="outline"
        size="lg"
        className="mt-[18px] w-full"
        onClick={() => place({ start: timeOn(date, start), end: timeOn(date, end) })}
      >
        Host an event
      </Button>
    </div>
  );
}
