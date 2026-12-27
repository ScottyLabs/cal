import { useDraft } from "~/context/DraftContext";
import { useSessions } from "~/context/CalendarContext";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, fromKey } from "../../utils/days";
import type { FreeTimes } from "../../utils/api/organizations";
import { weekday } from "../calendar/DayNumber";
import { Fact } from "./Facts";
import { bestTimes, freeAt } from "./freeTimes";

type Props = { times: FreeTimes; start: Date; end: Date };

/** How many followers are free at the time of the event being written, and when more of them are. */
export default function DraftFollowers({ times, start, end }: Props) {
  const { place } = useDraft();
  const { sessions, loading } = useSessions(times.start, dayKey(addDays(fromKey(times.start), 7)));
  const free = freeAt(times, start);
  const minutes = (end.getTime() - start.getTime()) / 60_000;
  const best = loading ? [] : bestTimes(times, minutes, sessions, campusNow());

  return (
    <Fact icon="people">
      {free !== undefined && (
        <b className="block font-semibold text-ink">
          About {free} of {times.followers} followers are free
        </b>
      )}
      <span className="max-md:hidden">Shading shows when followers are busy.</span>
      {best.length > 0 && (
        <div className="mt-2 flex gap-1.5">
          {best.map((time) => {
            const isChosen = time.start.getTime() === start.getTime();
            const clock = formatStart(time.start);
            return (
              <button
                key={time.start.getTime()}
                type="button"
                aria-pressed={isChosen}
                aria-label={`${formatDay(time.start)}, ${clock}, ${time.count} free`}
                className={`min-w-0 flex-1 rounded-control px-[9px] py-1.5 text-left leading-4 transition-colors max-md:py-2.5 ${isChosen ? "bg-ink text-surface" : "shadow-outline hover:bg-fill"}`}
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
      )}
    </Fact>
  );
}
