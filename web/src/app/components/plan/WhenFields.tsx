import { useId } from "react";
import { formatStart } from "../../utils/calendarUtils";
import { timeOn } from "../../utils/days";
import { lengthOf, moveFirst, type PlanWhen } from "../../utils/plan";
import Button, { buttonClass } from "../ui/Button";
import WordInput from "../ui/WordInput";

const LENGTHS = [30, 60, 90, 120];
const HOURS = Array.from({ length: 25 }, (_, hour) => hour * 60);

const CHIP = buttonClass({ variant: "chip", size: "sm" });

type HourProps = {
  label: string;
  value: number;
  hours: number[];
  onChange: (hour: number) => void;
};

function Hour({ label, value, hours, onChange }: HourProps) {
  return (
    <select
      aria-label={label}
      className={`${CHIP} cursor-pointer appearance-none max-md:text-16`}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {hours.map((hour) => (
        <option key={hour} value={hour}>
          {hour === 24 * 60 ? "Midnight" : formatStart(timeOn(new Date(), hour))}
        </option>
      ))}
    </select>
  );
}

type Props = { when: PlanWhen; error?: string; onChange: (when: PlanWhen) => void };

/** How long an event will be, and between which days and hours to look for a time. */
export default function WhenFields({ when, error, onChange }: Props) {
  const id = useId();
  const { minutes, first_day: first, last_day: last, day_start: start, day_end: end } = when;
  const set = (change: Partial<PlanWhen>) => onChange({ ...when, ...change });
  return (
    <div
      role="group"
      aria-label="Find a time"
      aria-describedby={error && id}
      className="grid gap-2"
    >
      <div role="group" aria-label="Length" className="flex flex-wrap gap-1.5">
        {LENGTHS.map((length) => (
          <Button
            key={length}
            variant="chip"
            size="sm"
            aria-pressed={minutes === length}
            onClick={() => set({ minutes: length })}
          >
            {lengthOf(length)}
          </Button>
        ))}
      </div>
      <p className="flex items-center gap-2 text-muted">
        <WordInput
          type="date"
          label="First day"
          value={first}
          onChange={(e) => onChange(moveFirst(when, e.target.value))}
        />
        to
        <WordInput
          type="date"
          label="Last day"
          value={last}
          min={first}
          onChange={(e) => set({ last_day: e.target.value })}
        />
      </p>
      <p className="flex items-center gap-2 text-muted">
        <Hour
          label="From"
          value={start}
          hours={HOURS.slice(0, -1)}
          onChange={(hour) => set({ day_start: hour })}
        />
        to
        <Hour
          label="Until"
          value={end}
          hours={HOURS.slice(1)}
          onChange={(hour) => set({ day_end: hour })}
        />
      </p>
      {error && (
        <p id={id} role="alert" className="text-now">
          {error}
        </p>
      )}
    </div>
  );
}
