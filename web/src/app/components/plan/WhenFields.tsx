import { useId } from "react";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { fromKey, timeOn } from "../../utils/days";
import { lengthOf, moveFirst, type PlanWhen } from "../../utils/plan";

const LENGTHS = [30, 60, 90, 120];
const HOURS = Array.from({ length: 25 }, (_, hour) => hour * 60);

const CHIP =
  "inline-flex min-h-[30px] items-center rounded-control bg-fill px-2.5 font-medium hover:bg-fill-strong max-md:min-h-10";

/** A day in words, over the field of the browser, which opens where it is clicked. */
function Day({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  onChange: (day: string) => void;
}) {
  return (
    <span
      className={`${CHIP} relative focus-within:ring-2 focus-within:ring-ink ${value ? "" : "text-faint"}`}
    >
      {value >= "2000" ? formatDay(fromKey(value)) : "Choose a day"}
      <input
        type="date"
        aria-label={label}
        className="absolute inset-0 w-full cursor-pointer opacity-0"
        value={value}
        min={min}
        onClick={(e) => e.currentTarget.showPicker?.()}
        onChange={(e) => onChange(e.target.value)}
      />
    </span>
  );
}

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
          <button
            key={length}
            type="button"
            aria-pressed={minutes === length}
            className={`${CHIP} aria-pressed:bg-ink aria-pressed:text-surface`}
            onClick={() => set({ minutes: length })}
          >
            {lengthOf(length)}
          </button>
        ))}
      </div>
      <p className="flex items-center gap-2 text-muted">
        <Day label="First day" value={first} onChange={(day) => onChange(moveFirst(when, day))} />
        to
        <Day label="Last day" value={last} min={first} onChange={(day) => set({ last_day: day })} />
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
