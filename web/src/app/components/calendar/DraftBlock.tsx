import { type CSSProperties, type PointerEvent, useRef, useState } from "react";
import { useDraft } from "~/context/DraftContext";
import { formatBlockHours } from "../../utils/calendarUtils";
import { dayKey, minutesOn, timeOn } from "../../utils/days";
import { useHours } from "./hours";

/** What is moved snaps to this, in minutes. */
const STEP = 15;
const SHORTEST = 30;
const MIDNIGHT = 24 * 60;

const between = (low: number, value: number, high: number) => Math.max(low, Math.min(value, high));

type Grip = {
  /** Its end is moved, and not all of it. */
  isEnd: boolean;
  /** From its top to the pointer, in minutes. */
  offset: number;
};

/** The event being written, in the week. It is dragged to another time, and longer or shorter by its lower edge. The form beside it has the same for the keyboard. */
export default function DraftBlock({ days }: { days: Date[] }) {
  const { block, place } = useDraft();
  const { hour, down } = useHours();
  const layer = useRef<HTMLDivElement>(null);
  const [grip, setGrip] = useState<Grip>();
  const index = block ? days.findIndex((day) => dayKey(day) === dayKey(block.start)) : -1;
  if (!block || block.allDay || index < 0) return null;

  const day = days[index]!;
  const start = minutesOn(day, block.start);
  const end = minutesOn(day, block.end);
  const bottom = Math.min(MIDNIGHT, Math.max(end, start + SHORTEST));

  const height = down(bottom - start) - 2;

  const at = (e: PointerEvent) => {
    const box = layer.current!.getBoundingClientRect();
    return {
      minutes: ((e.clientY - box.top) / hour) * 60,
      column: Math.floor(((e.clientX - box.left) / box.width) * days.length),
    };
  };
  const snap = (minutes: number) => Math.round(minutes / STEP) * STEP;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Selects no text on the way.
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const isEnd = (e.target as Element).classList.contains("draft-edge");
    setGrip({ isEnd, offset: at(e).minutes - start });
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!grip) return;
    const { minutes, column } = at(e);
    if (grip.isEnd) {
      const next = between(start + SHORTEST, snap(minutes), MIDNIGHT);
      if (next !== end) place({ start: block.start, end: timeOn(day, next) });
      return;
    }
    const next = days[between(0, column, days.length - 1)]!;
    const last = Math.max(0, MIDNIGHT - Math.max(SHORTEST, end - start));
    const from = between(0, snap(minutes - grip.offset), last);
    if (from === start && next === day) return;
    place({ start: timeOn(next, from), end: timeOn(next, from + end - start) });
  };

  return (
    <div
      ref={layer}
      aria-hidden
      className="pointer-events-none absolute inset-y-0 left-[54px] right-2.5 z-10"
    >
      <div
        className={`draft-block ${grip ? "is-held" : ""}`}
        style={{
          top: down(start) + 1,
          height,
          left: `calc(${(index / days.length) * 100}% + 2px)`,
          width: `calc(${100 / days.length}% - 4px)`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => setGrip(undefined)}
        onPointerCancel={() => setGrip(undefined)}
      >
        <div className="session-text">
          {/* The hours are what one looks at while it moves. */}
          <span
            className="line-clamp-[var(--lines)] font-semibold"
            style={{ "--lines": Math.max(1, Math.floor((height - 30) / 15)) } as CSSProperties}
          >
            {block.title.trim() || "New event"}
          </span>
          <span>{formatBlockHours(block.start, block.end).replaceAll(/ [AP]M/g, "")}</span>
        </div>
        <span className="draft-edge" />
      </div>
    </div>
  );
}
