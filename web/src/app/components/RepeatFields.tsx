import {
  choose,
  type Frequency,
  lastPossibleDay,
  type MonthDay,
  monthDays,
  type Pattern,
  presetName,
  type Repeat,
  untilOf,
} from "../utils/recurrence";
import { DAYS } from "../utils/days";
import type { repeatProblem } from "../utils/draft";
import Button from "./ui/Button";
import Field, { inputClass } from "./ui/Field";
import { quietLink } from "./ui/links";

const UNITS: Record<Frequency, string> = {
  DAILY: "day",
  WEEKLY: "week",
  MONTHLY: "month",
  YEARLY: "year",
};

type DaysOffProps = {
  /** What its dates fall on, from daysOffIn(). */
  off?: string;
  repeat: Repeat;
  onChange: (repeat: Repeat) => void;
};

export function DaysOff({ off, repeat, onChange }: DaysOffProps) {
  if (!off) return null;
  return (
    <p className="flex items-start gap-3">
      <span className="min-w-0 flex-1">
        {repeat.skipsDaysOff ? "Skips" : "Includes"} {off}
      </span>
      <button
        type="button"
        className={`${quietLink} flex-shrink-0`}
        onClick={() => onChange({ ...repeat, skipsDaysOff: !repeat.skipsDaysOff })}
      >
        {repeat.skipsDaysOff ? "Include" : "Skip"}
      </button>
    </p>
  );
}

type Props = {
  repeat: Repeat;
  /** The first date, which "every week" and "every month" follow. */
  startDate: string;
  /** While the day is still to be chosen, the last one that it can be. */
  last?: string;
  onChange: (repeat: Repeat) => void;
  problem?: ReturnType<typeof repeatProblem>;
};

export default function RepeatFields({ repeat, startDate, last, onChange, problem }: Props) {
  const { choice, custom } = repeat;
  const setCustom = (change: Partial<Pattern>) =>
    onChange({ ...repeat, custom: { ...custom, ...change } });

  const isWrong = (field: NonNullable<typeof problem>["field"]) =>
    ({ "aria-invalid": problem?.field === field ? true : undefined }) as const;

  const until = (control: object) => (
    <input
      {...control}
      {...isWrong("end")}
      type="date"
      className={inputClass}
      min={last ?? startDate}
      max={lastPossibleDay()}
      value={repeat.goesOn ? "" : untilOf(repeat, last ?? startDate)}
      onChange={(e) => onChange({ ...repeat, until: e.target.value, goesOn: false })}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <Field label="Repeats">
        {(control) => (
          <select
            {...control}
            {...isWrong("choice")}
            className={inputClass}
            value={choice}
            onChange={(e) =>
              onChange(choose(repeat, e.target.value as Repeat["choice"], startDate))
            }
          >
            <option value="none">Does not repeat</option>
            {(["weekly", "biweekly", "monthly"] as const).map((preset) => (
              <option key={preset} value={preset}>
                {presetName(preset, last ? undefined : startDate)}
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
        )}
      </Field>
      {choice !== "none" && choice !== "custom" && <Field label="End date">{until}</Field>}

      {choice === "custom" && (
        <>
          <div
            role="group"
            aria-label="Repeat every"
            className="grid grid-cols-[auto_4rem_6.5rem_minmax(0,1fr)] items-center gap-2 text-14"
          >
            Every
            <input
              type="number"
              inputMode="numeric"
              {...isWrong("interval")}
              aria-label="Interval"
              min={1}
              max={99}
              className={inputClass}
              value={custom.interval || ""}
              onChange={(e) => setCustom({ interval: Number(e.target.value) })}
            />
            <select
              aria-label="Unit"
              className={inputClass}
              value={custom.frequency}
              onChange={(e) => setCustom({ frequency: e.target.value as Frequency })}
            >
              {Object.entries(UNITS).map(([value, unit]) => (
                <option key={value} value={value}>
                  {custom.interval === 1 ? unit : `${unit}s`}
                </option>
              ))}
            </select>
            {custom.frequency === "MONTHLY" && !last && (
              <select
                aria-label="Day of the month"
                className={inputClass}
                value={custom.monthDay}
                onChange={(e) => setCustom({ monthDay: e.target.value as MonthDay })}
              >
                {monthDays(startDate).map(({ value, name }) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {custom.frequency === "WEEKLY" && !last && (
            <div role="group" aria-label="Days" className="flex gap-1.5">
              {DAYS.map((name, i) => {
                const on = custom.days.includes(i);
                return (
                  <Button
                    key={name}
                    variant="chip"
                    size="icon"
                    aria-label={name}
                    aria-pressed={on}
                    onClick={() =>
                      setCustom({
                        days: on ? custom.days.filter((d) => d !== i) : [...custom.days, i],
                      })
                    }
                  >
                    {name[0]}
                  </Button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)_9.5rem] items-end gap-2">
            <Field label="Ends">
              {(control) => (
                <select
                  {...control}
                  className={inputClass}
                  value={repeat.ends}
                  onChange={(e) =>
                    onChange({ ...repeat, ends: e.target.value as Repeat["ends"], goesOn: false })
                  }
                >
                  <option value="on">On a date</option>
                  <option value="after">After a number of events</option>
                </select>
              )}
            </Field>
            {repeat.ends === "on" ? (
              until({ "aria-label": "End date" })
            ) : (
              <input
                type="number"
                inputMode="numeric"
                {...isWrong("end")}
                aria-label="Number of events"
                min={1}
                className={inputClass}
                value={repeat.count || ""}
                onChange={(e) => onChange({ ...repeat, count: Number(e.target.value) })}
              />
            )}
          </div>
        </>
      )}

      {problem && (
        <p role="alert" className="-mt-2 text-now">
          {problem.text}
        </p>
      )}
    </div>
  );
}
