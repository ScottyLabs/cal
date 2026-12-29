import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { formatDay } from "../../utils/calendarUtils";
import { formatMinutes } from "../../utils/dateService";
import { fromKey } from "../../utils/days";
import {
  cellsOf,
  covers,
  daysOf,
  isBusyIn,
  mark,
  type Marks,
  type MyDays,
  type PlanWhen,
  type Span,
  wholeOf,
} from "../../utils/plan";
import Hours, { boxOf, moveFocus } from "./Hours";

/** A finger that rests so long marks. One that moves before scrolls the page. */
const HOLD = 220;
const STILL = 8;

type Cell = { day: string; span: Span };
type Drag = { from: Cell; to: Cell; isBusy: boolean };

/** The half hour under the pointer. */
function cellAt(x: number, y: number): Cell | undefined {
  const button = document.elementFromPoint(x, y)?.closest<HTMLElement>("button[data-from]");
  if (!button) return undefined;
  return cellOf(button);
}

const cellOf = (button: HTMLElement): Cell => ({
  day: button.closest<HTMLElement>("[data-day]")!.dataset.day!,
  span: [Number(button.dataset.from), Number(button.dataset.to)],
});

type Own = Pick<Props, "when" | "taken">;

/** One half hour, or with it the whole class that it is in. */
const tapped = (marks: Marks, { day, span }: Cell, own: Own) =>
  mark(marks, own, {
    days: [day],
    span: wholeOf(own.taken, day, span),
    isBusy: !isBusyIn(marks, own.taken, day, span),
  });

/** Everything between where the drag began and where it is. */
function dragged(marks: Marks, { from, to, isBusy }: Drag, own: Own) {
  if (from.day === to.day && from.span[0] === to.span[0]) return tapped(marks, from, own);
  const [first, last] = [from.day, to.day].sort();
  const days = daysOf(own.when).filter((day) => day >= first! && day <= last!);
  const span: Span = [Math.min(from.span[0], to.span[0]), Math.max(from.span[1], to.span[1])];
  return mark(marks, own, { days, span, isBusy });
}

const hours = (from: number, to: number) => formatMinutes(from, to).replaceAll(/ [AP]M/g, "");

type Props = {
  when: PlanWhen;
  taken: MyDays;
  marks: Marks;
  onChange: (marks: Marks) => void;
};

/** Someone's own days: what they go to is filled in, which a tap takes out, and they drag over what else does not work. The keyboard goes from one half hour to the next, marks with Space, and more of them with Shift. */
export default function MarkHours({ when, taken, marks, onChange }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag>();
  const [at, setAt] = useState<string>();
  const cells = cellsOf(when);
  const shown = drag ? dragged(marks, drag, { when, taken }) : marks;

  // What a drag needs while it lasts, for listeners that are added once.
  const now = useRef({ drag, marks, when, taken, onChange });
  now.current = { drag, marks, when, taken, onChange };
  const held = useRef<{ x: number; y: number; cell: Cell; timer?: number }>(undefined);

  useEffect(() => {
    const element = grid.current!;
    const start = (cell: Cell) => {
      const next = {
        from: cell,
        to: cell,
        isBusy: !isBusyIn(now.current.marks, now.current.taken, cell.day, cell.span),
      };
      now.current.drag = next;
      setDrag(next);
    };
    const end = () => {
      window.clearTimeout(held.current?.timer);
      held.current = undefined;
      now.current.drag = undefined;
      setDrag(undefined);
    };
    const onDown = (e: PointerEvent) => {
      const cell = cellAt(e.clientX, e.clientY);
      if (!cell || !e.isPrimary || e.button !== 0) return;
      held.current = { x: e.clientX, y: e.clientY, cell };
      if (e.pointerType === "touch") {
        held.current.timer = window.setTimeout(() => start(cell), HOLD);
      } else start(cell);
    };
    const onMove = (e: PointerEvent) => {
      const { drag: before } = now.current;
      if (!held.current || !e.isPrimary) return;
      if (!before) {
        const moved = Math.hypot(e.clientX - held.current.x, e.clientY - held.current.y);
        if (moved > STILL) end();
        return;
      }
      const to = cellAt(e.clientX, e.clientY);
      if (!to || (to.day === before.to.day && to.span[0] === before.to.span[0])) return;
      now.current.drag = { ...before, to };
      setDrag(now.current.drag);
    };
    const onUp = () => {
      if (!held.current) return;
      // A tap is over before it is held.
      if (!now.current.drag) start(held.current.cell);
      const { drag: done, marks: before, onChange: change, ...own } = now.current;
      change(dragged(before, done!, own));
      end();
    };
    // Once a finger marks, the page stays where it is.
    const onTouchMove = (e: TouchEvent) => now.current.drag && e.preventDefault();
    const onMenu = (e: Event) => held.current?.timer && e.preventDefault();

    element.addEventListener("pointerdown", onDown);
    element.addEventListener("touchmove", onTouchMove, { passive: false });
    element.addEventListener("contextmenu", onMenu);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", end);
    return () => {
      end();
      element.removeEventListener("pointerdown", onDown);
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("contextmenu", onMenu);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", end);
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    const button = (e.target as Element).closest<HTMLElement>("button[data-from]");
    if (!button) return;
    const from = cellOf(button);
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      onChange(tapped(marks, from, { when, taken }));
      return;
    }
    const next = moveFocus(e as KeyboardEvent<HTMLElement>);
    if (!next || !e.shiftKey) return;
    const to = cellOf(next);
    const isBusy = isBusyIn(marks, taken, from.day, from.span);
    onChange(mark(marks, { when, taken }, { days: [to.day], span: to.span, isBusy }));
  };

  const first = `${when.first_day}/${when.day_start}`;
  const keys = new Set(daysOf(when).flatMap((day) => cells.map(([from]) => `${day}/${from}`)));
  const current = at && keys.has(at) ? at : first;

  return (
    <Hours ref={grid} when={when} label="Times you can't make" onKeyDown={onKeyDown}>
      {(day) => (
        <>
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
            {cells
              .filter(([from]) => from % 60 === 0 && from > when.day_start)
              .map(([from]) => (
                <div
                  key={from}
                  className="absolute inset-x-0 border-t border-line"
                  style={{ top: boxOf(when, from, from).top }}
                />
              ))}
            {taken[day]?.map(({ start, end, title }) => (
              <div
                key={`${start}/${title}`}
                className="absolute inset-x-0 overflow-hidden rounded bg-surface"
                style={boxOf(when, start, end)}
              >
                <p
                  className={`h-full truncate rounded px-1.5 py-1 text-12 leading-4 max-md:px-1 max-md:text-11 ${covers(shown.skips[day], [start, end]) ? "text-faint shadow-outline" : "bg-fill-strong text-muted"}`}
                >
                  {title}
                </p>
              </div>
            ))}
            {shown.busy[day]?.map(([from, to]) => (
              <div
                key={from}
                className="absolute inset-x-0 overflow-hidden rounded border-y border-surface bg-muted px-1.5 py-1 text-12 font-medium leading-4 text-surface max-md:px-1 max-md:text-11"
                style={boxOf(when, from, to)}
              >
                {to - from >= 60 && hours(from, to)}
              </div>
            ))}
          </div>
          {cells.map((span) => {
            const [from, to] = span;
            const key = `${day}/${from}`;
            const mine = taken[day]?.find(({ start, end }) => start < to && end > from);
            return (
              <button
                key={from}
                type="button"
                data-from={from}
                data-to={to}
                tabIndex={key === current ? 0 : -1}
                aria-pressed={isBusyIn(shown, taken, day, span)}
                aria-label={[
                  formatDay(fromKey(day)),
                  formatMinutes(from, to),
                  ...(mine ? [mine.title] : []),
                ].join(", ")}
                className="absolute inset-x-0 cursor-cell select-none rounded hover:bg-fill focus-visible:z-[2] [-webkit-touch-callout:none]"
                style={boxOf(when, from, to)}
                onFocus={() => setAt(key)}
              />
            );
          })}
        </>
      )}
    </Hours>
  );
}
