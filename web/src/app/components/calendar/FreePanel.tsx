"use client";

import { useSchedule } from "~/context/ScheduleContext";
import { formatBlockHours, formatLength, formatLongDay } from "../../utils/calendarUtils";
import { fromKey, timeOn } from "../../utils/days";
import { belongsTo, keyOf, startOf } from "../../utils/session";
import { LoadError } from "../ui/States";
import { ROWS, usePointing } from "./DayList";
import { RowsLoading } from "./DayPanel";
import DayRow, { timeOf } from "./DayRow";
import { fitting, type Free } from "./free";
import { foldHelp } from "./placement";
import { useWeek } from "./useWeek";

/** What is on while the person is free: first from the clubs and courses they follow. */
export default function FreePanel({ day, start, end }: Free & { day: string }) {
  const { followed } = useSchedule();
  const { sessions, loading, failed, retry } = useWeek(day);
  usePointing();
  const date = fromKey(day);

  const open = fitting(sessions, date, { start, end });
  const events = open.filter(({ kind }) => kind === "event");
  const help = open.filter((s) => s.kind === "help" && followed.has(belongsTo(s)));
  const isFollowed = (session: (typeof events)[number]) => followed.has(belongsTo(session));
  const groups = [
    { title: "From your clubs", items: events.filter(isFollowed).map((s) => [s]) },
    {
      title: "From your courses",
      items: foldHelp(help, date)
        .sort((a, b) => a.start - b.start)
        .map((item) => item.sessions),
    },
    { title: "On campus", items: events.filter((s) => !isFollowed(s)).map((s) => [s]) },
  ].filter(({ items }) => items.length > 0);

  return (
    <>
      <h2 className="title pr-16">
        Free {formatBlockHours(timeOn(date, start), timeOn(date, end))}
      </h2>
      <p className="mb-3.5 mt-[3px] text-muted">
        {formatLongDay(date)}, {formatLength(end - start)}
      </p>
      {failed ? (
        <LoadError onRetry={retry}>Could not load this day.</LoadError>
      ) : loading ? (
        <RowsLoading />
      ) : (
        groups.map(({ title, items }) => (
          <section key={title} aria-label={title} className="mb-6">
            <h3 className="mb-1.5 font-semibold">{title}</h3>
            <ul className={ROWS}>
              {items.map((sessions, i) => (
                <DayRow
                  key={keyOf(sessions[0]!)}
                  sessions={sessions}
                  time={timeOf(sessions[0]!, date)}
                  isSameTime={
                    i > 0 &&
                    startOf(items[i - 1]![0]!).getTime() === startOf(sessions[0]!).getTime()
                  }
                />
              ))}
            </ul>
          </section>
        ))
      )}
      {!loading && !failed && groups.length === 0 && (
        <p className="text-muted">Nothing on campus fits here</p>
      )}
    </>
  );
}
