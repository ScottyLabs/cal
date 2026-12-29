import { useId } from "react";
import { lengthOf, moveFirst, type PlanWhen } from "../../utils/plan";
import { buttonClass } from "../ui/Button";
import WordInput from "../ui/WordInput";
import { formatHour } from "../../utils/dateService";

/** Every quarter of an hour, up to 8 hours. */
const LENGTHS = Array.from({ length: 32 }, (_, i) => (i + 1) * 15);
const HOURS = Array.from({ length: 25 }, (_, hour) => hour * 60);

const CHIP = buttonClass({ variant: "chip", size: "sm" });

const hourOf = (at: number) => (at === 24 * 60 ? "Midnight" : formatHour(at));

type ChoiceProps = {
  label: string;
  /** In minutes. */
  value: number;
  values: number[];
  nameOf?: (value: number) => string;
  onChange: (value: number) => void;
};

function Choice({ label, value, values, nameOf = hourOf, onChange }: ChoiceProps) {
  return (
    <select
      aria-label={label}
      className={`${CHIP} cursor-pointer appearance-none [field-sizing:content] max-md:text-16`}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {values.map((one) => (
        <option key={one} value={one}>
          {nameOf(one)}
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
      <p className="flex">
        <Choice
          label="Length"
          value={minutes}
          values={LENGTHS}
          nameOf={lengthOf}
          onChange={(length) => set({ minutes: length })}
        />
      </p>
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
        <Choice
          label="From"
          value={start}
          values={HOURS.slice(0, -1)}
          onChange={(hour) => set({ day_start: hour })}
        />
        to
        <Choice
          label="Until"
          value={end}
          values={HOURS.slice(1)}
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
