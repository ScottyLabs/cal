import { useDraft } from "~/context/DraftContext";
import { useSessions } from "~/context/CalendarContext";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, fromKey } from "../../utils/days";
import type { FreeTimes } from "../../utils/api/organizations";
import { weekday } from "../calendar/DayNumber";
import { bestTimes, freeAt } from "./freeTimes";

type Props = { times: FreeTimes; start: Date };

/** How many followers are free at the time of the event being written. */
export function FreeFollowers({ times, start }: Props) {
  const free = freeAt(times, start);
  return (
    <>
      {free !== undefined && <p>{`About ${free} of ${times.followers} followers are free`}</p>}
      <p className="max-md:hidden">Shading shows when followers are busy.</p>
    </>
  );
}

/** When more of them are. */
export function BestTimes({ times, start, end }: Props & { end: Date }) {
  const { place } = useDraft();
  const { sessions, loading } = useSessions(times.start, dayKey(addDays(fromKey(times.start), 7)));
  const minutes = (end.getTime() - start.getTime()) / 60_000;
  const best = loading ? [] : bestTimes(times, minutes, sessions, campusNow());
  if (best.length === 0) return null;
  return (
    <div role="group" aria-label="Best times for followers" className="mt-3 flex gap-1.5">
      {best.map((time) => {
        const isChosen = time.start.getTime() === start.getTime();
        const clock = formatStart(time.start);
        return (
          <button
            key={time.start.getTime()}
            type="button"
            aria-pressed={isChosen}
            aria-label={`${formatDay(time.start)}, ${clock}, ${time.count} free`}
            className={`min-w-0 flex-1 rounded-control px-[9px] py-1.5 text-left leading-4 transition-colors max-md:py-2.5 ${isChosen ? "bg-ink text-surface" : "bg-fill hover:bg-fill-strong"}`}
            onClick={() => place(time)}
          >
            <b
              className={`block truncate font-semibold ${isChosen ? "" : "text-ink"}`}
            >{`${weekday(time.start)} ${clock}`}</b>
            {time.count} free
          </button>
        );
      })}
    </div>
  );
}
