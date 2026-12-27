import { type CSSProperties, useEffect, useRef } from "react";
import { type CourseWeek, datesOf, dayName, type Slot, timesOf } from "../../utils/courseWeek";
import { formatMinutes } from "../../utils/dateService";
import { haveLectures, sectionName } from "../../utils/sections";
import Button from "../ui/Button";
import type { IsYours } from "./SectionMap";

type Props = {
  slot: Slot;
  week: CourseWeek;
  chosen: string[];
  isGoing: IsYours;
  overlaps: Map<string, string[]>;
  /** The block it was opened from, on a page. There it floats beside it, because the week is higher than the screen. */
  beside?: HTMLElement;
  onChoose: (name: string) => void;
  onClose: () => void;
};

const WIDTH = 288;
const GAP = 6;

/** Under its block, and inside the week that both are in. */
function placeUnder(block: HTMLElement): CSSProperties {
  const week = block.closest(".week")!.getBoundingClientRect();
  const { left, bottom } = block.getBoundingClientRect();
  return {
    width: WIDTH,
    top: bottom - week.top + GAP,
    left: Math.max(0, Math.min(left - week.left, week.width - WIDTH)),
  };
}

/** The sections that meet at one time, to choose from, with what each overlaps said first. */
export default function SlotOptions(props: Props) {
  const { slot, week, chosen, isGoing, overlaps, beside, onChoose, onClose } = props;
  const hasLectures = haveLectures(week.slots.flatMap(({ sections }) => sections));
  const box = useRef<HTMLDivElement>(null);
  const { day, start, end, sections } = slot;

  useEffect(() => {
    box.current?.querySelector("button")?.focus({ preventScroll: true });
    box.current?.scrollIntoView?.({ block: "nearest" });
  }, [slot]);

  // A click anywhere else is an answer too. One on a block of the week is for that block.
  useEffect(() => {
    if (!beside) return;
    const onPointerDown = ({ target }: PointerEvent) => {
      if (box.current?.contains(target as Node) || (target as Element).closest(".week")) return;
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [beside, onClose]);

  return (
    <div
      ref={box}
      role="group"
      aria-label={`${dayName(day)} ${formatMinutes(start, end)}`}
      className={
        beside
          ? "absolute z-20 scroll-my-4 rounded-sheet bg-raised p-3 shadow-float"
          : "mt-3 rounded-control bg-fill p-3"
      }
      style={beside && placeUnder(beside)}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // Closes this, and not the panel around it.
        e.preventDefault();
        onClose();
      }}
    >
      <p className="font-semibold">
        {dayName(day)} {formatMinutes(start, end)}
      </p>
      <ul className="relative no-scrollbar mt-1 max-h-64 overflow-y-auto">
        {sections.map((section) => {
          const { name, meetings } = section;
          const isYours = chosen.includes(name);
          const numbers = overlaps.get(name)!;
          const rooms = [...new Set(meetings.flatMap(({ room }) => room ?? []))];
          const details = [
            // Its other times, where the title does not say all.
            meetings.length > 1 || meetings[0]!.days.length > 1 ? timesOf(section) : undefined,
            datesOf(section, week),
            rooms.join(", "),
            !isYours && isGoing(name, slot) ? "only this week" : undefined,
          ].filter(Boolean);
          return (
            <li key={name} className="flex items-center gap-3 py-1">
              <div className="min-w-0 flex-1">
                <p>{sectionName(name, hasLectures)}</p>
                {details.length > 0 && <p className="text-muted">{details.join(", ")}</p>}
                {numbers.length > 0 && <p className="text-now">Overlaps {numbers.join(", ")}</p>}
              </div>
              <Button
                variant={isYours ? "quiet" : "outline"}
                size="sm"
                aria-pressed={isYours}
                aria-label={`${isYours ? "Your section" : "Choose"}: ${sectionName(name, hasLectures)}`}
                onClick={() => (isYours ? onClose() : onChoose(name))}
              >
                {isYours ? "Yours" : "Choose"}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
