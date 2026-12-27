import {
  choose,
  DAYS,
  describeRepeat,
  type Frequency,
  lastPossibleDay,
  type MonthDay,
  monthDays,
  type Pattern,
  presetName,
  type Repeat,
  untilOf,
} from "../utils/recurrence";
import Field, { inputClass } from "./ui/Field";

const UNITS: Record<Frequency, string> = {
  DAILY: "day",
  WEEKLY: "week",
  MONTHLY: "month",
  YEARLY: "year",
};

type Props = {
  repeat: Repeat;
  /** The first date, which "every week" and "every month" follow. */
  startDate: string;
  onChange: (repeat: Repeat) => void;
  error?: string;
};

export default function RepeatFields({ repeat, startDate, onChange, error }: Props) {
  const { choice, custom } = repeat;
  const setCustom = (change: Partial<Pattern>) =>
    onChange({ ...repeat, custom: { ...custom, ...change } });

  const until = (control: object) => (
    <input
      {...control}
      type="date"
      className={inputClass}
      min={startDate}
      max={lastPossibleDay()}
      value={repeat.goesOn ? "" : untilOf(repeat, startDate)}
      onChange={(e) => onChange({ ...repeat, until: e.target.value, goesOn: false })}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-[minmax(0,1fr)_9.5rem] items-start gap-2">
        <div className={choice === "none" || choice === "custom" ? "col-span-2" : ""}>
          <Field label="Repeats">
            {(control) => (
              <select
                {...control}
                aria-invalid={error ? true : undefined}
                className={inputClass}
                value={choice}
                onChange={(e) =>
                  onChange(choose(repeat, e.target.value as Repeat["choice"], startDate))
                }
              >
                <option value="none">Does not repeat</option>
                {(["weekly", "biweekly", "monthly"] as const).map((preset) => (
                  <option key={preset} value={preset}>
                    {presetName(preset, startDate)}
                  </option>
                ))}
                <option value="custom">Custom</option>
              </select>
            )}
          </Field>
        </div>
        {choice !== "none" && choice !== "custom" && <Field label="End date">{until}</Field>}
      </div>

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
            {custom.frequency === "MONTHLY" && (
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

          {custom.frequency === "WEEKLY" && (
            <div role="group" aria-label="Days" className="flex gap-1.5">
              {DAYS.map((name, i) => {
                const on = custom.days.includes(i);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-label={name}
                    aria-pressed={on}
                    className={`h-10 w-10 rounded-full text-14 font-medium transition-colors ${
                      on ? "bg-ink text-surface" : "bg-fill text-ink hover:bg-fill-strong"
                    }`}
                    onClick={() =>
                      setCustom({
                        days: on ? custom.days.filter((d) => d !== i) : [...custom.days, i],
                      })
                    }
                  >
                    {name[0]}
                  </button>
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

      {choice !== "none" && (
        <p
          role={error ? "alert" : undefined}
          className={`-mt-2 text-13 ${error ? "text-now" : "text-muted"}`}
        >
          {error ?? describeRepeat(repeat, startDate)}
        </p>
      )}
    </div>
  );
}
