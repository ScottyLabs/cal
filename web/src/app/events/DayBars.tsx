import type { KeyboardEvent, PointerEvent } from "react";
import { BAR, MIDNIGHT, STEP, timeAt, within } from "./onCampus";
import { formatHour } from "../utils/dateService";

const KEYS: Record<string, number> = {
  ArrowLeft: -STEP,
  ArrowDown: -STEP,
  ArrowRight: STEP,
  ArrowUp: STEP,
  PageDown: -60,
  PageUp: 60,
  Home: -MIDNIGHT,
  End: MIDNIGHT,
};

type Props = {
  /** The time that is chosen, after midnight, or else the whole day is shown. */
  minutes?: number;
  /** The time it is, if that is on this day. */
  now?: number;
  /** In minutes after midnight. */
  first: number;
  /** Where something is on in each quarter of an hour. */
  bars: (string | undefined)[][];
  /** The ink of a building. */
  inkOf: (building?: string) => string | undefined;
  /** "11 events" */
  count: string;
  /** Not known yet, and only its room is there. */
  isWaiting: boolean;
  onMove: (minutes: number) => void;
};

/** The day as bars, each building in its ink, strong where the map shows them, and a red line at the time. Dragging along them or the arrow keys move it. */
export default function DayBars({
  minutes,
  now,
  first,
  bars,
  inkOf,
  count,
  isWaiting,
  onMove,
}: Props) {
  const share = (time: number) => `${((time - first) / (MIDNIGHT - first)) * 100}%`;
  const most = Math.max(1, ...bars.map((bar) => bar.length));
  const hours = (MIDNIGHT - first) / 60;
  const every = hours > 18 ? 4 : 2;
  const labels = Array.from({ length: hours + 1 }, (_, i) => first + i * 60).filter(
    (time) => (time / 60) % every === 0,
  );

  const at = minutes ?? now;
  const isShown = (time: number) =>
    minutes === undefined
      ? time + BAR > (now ?? 0)
      : Math.floor(time / 60) === Math.floor(minutes / 60);

  const move = (next: number) => {
    if (next !== minutes) onMove(next);
  };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    move(timeAt((e.clientX - box.left) / box.width, first));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = KEYS[e.key];
    if (!step || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    move(within(Math.round((at ?? MIDNIGHT / 2) / STEP) * STEP + step, first));
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Time"
      aria-valuemin={first}
      aria-valuemax={MIDNIGHT - STEP}
      aria-valuenow={at ?? first}
      aria-valuetext={`${minutes === undefined ? "Whole day" : formatHour(minutes)}, ${count}`}
      className={`relative cursor-ew-resize touch-none select-none rounded pt-3 ${isWaiting ? "invisible" : ""}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e);
      }}
      onKeyDown={onKeyDown}
    >
      <div className="relative flex h-[62px] items-end gap-0.5 max-md:h-12 max-md:gap-px">
        {bars.map((bar, i) => {
          const time = first + i * BAR;
          return (
            <span
              key={time}
              data-bar={bar.length}
              className={`flex h-full min-w-0 flex-1 flex-col-reverse transition-opacity ${isShown(time) ? "" : "opacity-30"}`}
            >
              {/* With nothing on, only the ground is left. */}
              <i className="h-px flex-shrink-0 bg-line-strong" />
              {bar.map((building, at) => (
                <i
                  key={at}
                  className={inkOf(building) ? "" : "bg-ink opacity-30"}
                  style={{ height: `${100 / most}%`, background: inkOf(building) }}
                />
              ))}
            </span>
          );
        })}
        {at !== undefined && (
          <span
            className="absolute -bottom-1 -top-3 w-0.5 -translate-x-px bg-now"
            style={{ left: share(at) }}
          />
        )}
      </div>
      <div className="relative mt-1.5 h-4 text-11 leading-4 text-faint">
        {labels.map((time) => {
          const name = formatHour(time);
          const at =
            time === first ? "" : time === MIDNIGHT ? "-translate-x-full" : "-translate-x-1/2";
          // Beside the first and the last, which are longer.
          const isTight = time === first + every * 60 || time === MIDNIGHT - every * 60;
          return (
            <span
              key={time}
              className={`absolute whitespace-nowrap ${at} ${isTight ? "max-[359px]:hidden" : ""}`}
              style={{ left: share(time) }}
            >
              {time === first || time % (MIDNIGHT / 2) === 0 ? name : name.replace(/ [AP]M/, "")}
            </span>
          );
        })}
      </div>
    </div>
  );
}
