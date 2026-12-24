"use client";

import { useDraft } from "~/context/DraftContext";
import { useSchedule } from "~/context/ScheduleContext";
import { formatBlockHours, formatLength, formatLongDay } from "../../utils/calendarUtils";
import { fromKey, timeOn } from "../../utils/days";
import { keyOf, overlapOf } from "../../utils/session";
import { LoadError } from "../ui/States";
import { ROWS, usePointing } from "./DayList";
import { RowsLoading } from "./DayPanel";
import DayRow, { timeOf } from "./DayRow";
import { fitting, type Free } from "./free";
import { useWeek } from "./useWeek";

/** What is on while the person is free, in order of time. */
export default function FreePanel({ day, start, end }: Free & { day: string }) {
  const { followed } = useSchedule();
  const { place } = useDraft();
  const { sessions, loading, failed, retry } = useWeek(day);
  usePointing();
  const date = fromKey(day);
  const found = fitting(sessions, date, { start, end }, followed);

  return (
    <div className="pt-px">
      <h2 className="title pr-10">
        Free {formatBlockHours(timeOn(date, start), timeOn(date, end))}
      </h2>
      <p className="mb-3.5 mt-[3px] text-muted">
        {formatLongDay(date)}, {formatLength(end - start)}
      </p>
      {failed ? (
        <LoadError onRetry={retry}>Could not load this day.</LoadError>
      ) : loading ? (
        <RowsLoading />
      ) : found.length > 0 ? (
        <ul className={ROWS}>
          {found.map((session, i) => (
            <DayRow
              key={keyOf(session)}
              sessions={[session]}
              time={timeOf(session, date)}
              isSameTime={found[i - 1]?.start === session.start}
              overlap={overlapOf(session, sessions)}
            />
          ))}
        </ul>
      ) : (
        <p className="text-[13.5px] leading-5 text-muted">Nothing on campus fits here yet.</p>
      )}
      <button
        type="button"
        className="mt-[18px] h-[42px] w-full rounded-[7px] font-semibold shadow-[inset_0_0_0_1px_rgb(var(--ink)/0.17)] hover:bg-fill max-md:h-12 max-md:text-[15px]"
        onClick={() => place({ start: timeOn(date, start), end: timeOn(date, end) })}
      >
        Host something then
      </button>
    </div>
  );
}
