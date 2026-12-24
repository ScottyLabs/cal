import { useEffect, useRef } from "react";
import { type CourseWeek, datesOf, dayName, type Slot, timesOf } from "../../utils/courseWeek";
import { formatMinutes } from "../../utils/dateService";
import { sectionName } from "../../utils/sections";
import Button from "../ui/Button";

type Props = {
  slot: Slot;
  week: CourseWeek;
  chosen: string[];
  overlaps: Map<string, string[]>;
  onChoose: (name: string) => void;
  onClose: () => void;
};

/** The sections that meet at one time, to choose from, with what each overlaps said first. */
export default function SlotOptions({ slot, week, chosen, overlaps, onChoose, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const { day, start, end, sections } = slot;

  useEffect(() => {
    box.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [slot]);

  return (
    <div
      ref={box}
      role="group"
      aria-label={`${dayName(day)} ${formatMinutes(start, end)}`}
      className="mt-3 rounded-control bg-fill p-3"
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
      <ul className="no-scrollbar mt-1 max-h-64 overflow-y-auto">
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
          ].filter(Boolean);
          return (
            <li key={name} className="flex items-center gap-3 py-1">
              <div className="min-w-0 flex-1">
                <p>{sectionName(name)}</p>
                {details.length > 0 && <p className="text-muted">{details.join(", ")}</p>}
                {numbers.length > 0 && <p className="text-now">Overlaps {numbers.join(", ")}</p>}
              </div>
              <Button
                variant={isYours ? "quiet" : "outline"}
                size="sm"
                aria-pressed={isYours}
                aria-label={`${isYours ? "Your section" : "Choose"}: ${sectionName(name)}`}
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
