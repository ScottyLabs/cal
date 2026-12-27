import { type ReactNode, useId, useState } from "react";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { type Draft, enteredSpots, isRepeating } from "../../utils/draft";
import {
  beforeStart,
  type Clock,
  dayBefore,
  daysBefore,
  minutesBefore,
  toInstant,
} from "../../utils/when";
import Icon from "../ui/Icon";
import Switch from "../ui/Switch";
import { INPUT } from "./DraftWhen";
import { LINK } from "./Host";

type Errors = { spots?: string; closes?: string; link?: string };
type Props = {
  draft: Draft;
  /** As it is saved. */
  first: Draft;
  isNew: boolean;
  errors: Errors;
  onChange: (change: Partial<Draft>) => void;
};

/** "Sign-up required, 40 spots, link only" */
function textOf(draft: Draft) {
  const spots = enteredSpots(draft);
  const how = {
    none: "No sign-up needed",
    here: `Sign-up required${spots ? `, ${spots} spot${spots === 1 ? "" : "s"}` : ""}`,
    elsewhere: "Sign up on another site",
  }[draft.signUp];
  return draft.isListed ? how : `${how}, link only`;
}

function Problem({ id, children }: { id: string; children?: string }) {
  return (
    children && (
      <p id={id} className="mt-1.5 text-now">
        {children}
      </p>
    )
  );
}

const describedBy = (id: string, error?: string) =>
  ({ "aria-invalid": error ? true : undefined, "aria-describedby": error && id }) as const;

const FIVE_PM = "17:00";

/** Five in the afternoon of the day before, or if that has passed, when it starts. */
function usualLastDay({ when, timeZone }: Draft) {
  const clock = { date: dayBefore(when, 1), time: FIVE_PM };
  return new Date(toInstant(clock, timeZone)) > new Date() ? minutesBefore(when, clock) : 0;
}

/** "Thu, Jan 21, 5 PM", or for an event with many dates "1 day before each date, 5 PM". */
function lastDayText(draft: Draft, { date, time }: Clock) {
  const at = new Date(`${date}T${time}`);
  if (!isRepeating(draft)) return `${formatDay(at)}, ${formatStart(at)}`;
  const days = daysBefore(draft.when, date);
  const day = days === 0 ? "On each date" : `${days} day${days === 1 ? "" : "s"} before each date`;
  return `${day}, ${formatStart(at)}`;
}

type LastDayProps = Pick<Props, "draft" | "onChange"> & { error?: string };

/** Until when people can sign up, in words. They open the fields. */
function LastDay({ draft, error, onChange }: LastDayProps) {
  const id = useId();
  const [isOpened, setIsOpened] = useState(false);
  // While a field is empty, there is no moment to work it out from.
  const [typed, setTyped] = useState<Clock>({ date: "", time: "" });
  const { when, closes, timeZone } = draft;
  if (!when.startDate) return null;

  if (closes === null) {
    return (
      <p className="mt-2">
        <button
          type="button"
          className={`${LINK} max-md:h-9`}
          onClick={() => {
            setIsOpened(true);
            onChange({ closes: usualLastDay(draft) });
          }}
        >
          Add a deadline
        </button>
      </p>
    );
  }

  const clock = closes === "" ? typed : beforeStart(when, closes);
  const { date, time } = clock;
  const type = (change: Partial<Clock>) => {
    const next = { ...clock, ...change };
    setTyped(next);
    setIsOpened(true);
    // While a year is typed, it is the year 2 first.
    onChange({ closes: next.date >= "2000" && next.time ? minutesBefore(when, next) : "" });
  };
  const field = describedBy(id, error);
  const isPast =
    closes !== "" && !isRepeating(draft) && new Date(toInstant(clock, timeZone)) < new Date();

  return (
    <div className="mt-2">
      {isOpened || error || closes === "" ? (
        <div className="flex flex-wrap items-center gap-2">
          Deadline
          {isRepeating(draft) ? (
            <>
              <input
                {...field}
                inputMode="numeric"
                autoComplete="off"
                aria-label="Days before each date"
                className={`${INPUT} w-[48px] text-ink`}
                value={date && daysBefore(when, date)}
                onChange={(e) =>
                  type({
                    date: /^\d{1,3}$/.test(e.target.value)
                      ? dayBefore(when, Number(e.target.value))
                      : "",
                  })
                }
              />
              {date && daysBefore(when, date) === 1 ? "day" : "days"} before each date
            </>
          ) : (
            <input
              {...field}
              type="date"
              aria-label="Deadline date"
              className={`${INPUT} text-ink`}
              max={when.startDate}
              value={date}
              onChange={(e) => type({ date: e.target.value })}
            />
          )}
          <input
            {...field}
            type="time"
            aria-label="Deadline time"
            className={`${INPUT} text-ink`}
            value={time}
            onChange={(e) => type({ time: e.target.value })}
          />
          <button
            type="button"
            aria-label="Remove deadline"
            className={`${LINK} max-md:h-9`}
            onClick={() => {
              setIsOpened(false);
              onChange({ closes: null });
            }}
          >
            Remove
          </button>
        </div>
      ) : (
        <p className="flex items-center gap-2">
          Deadline
          <button
            type="button"
            aria-expanded={false}
            className={`${INPUT} text-left text-ink hover:bg-fill-strong`}
            onClick={() => setIsOpened(true)}
          >
            {lastDayText(draft, clock)}
          </button>
        </p>
      )}
      <Problem id={id}>{error}</Problem>
      {!error && isPast && <p className="mt-1.5 text-now">This deadline has passed</p>}
    </div>
  );
}

const RADIO =
  "mt-[2px] h-3.5 w-3.5 cursor-pointer appearance-none rounded-full shadow-[0_0_0_1.5px_rgb(var(--ink)/0.3)] checked:bg-ink checked:shadow-[inset_0_0_0_3px_rgb(var(--surface)),0_0_0_1.5px_rgb(var(--ink))] max-md:mt-[3px]";

type ChoiceProps = {
  name: string;
  title: string;
  isChosen: boolean;
  onChoose: () => void;
  children?: ReactNode;
};

function Choice({ name, title, isChosen, onChoose, children }: ChoiceProps) {
  return (
    <div>
      <label className="grid cursor-pointer grid-cols-[24px_minmax(0,1fr)] py-[7px] max-md:py-2.5">
        <input type="radio" name={name} className={RADIO} checked={isChosen} onChange={onChoose} />
        <span className={isChosen ? "font-semibold" : "font-medium text-muted"}>{title}</span>
      </label>
      {isChosen && children && (
        <div className="-mt-[7px] pb-[7px] pl-6 text-13 text-muted">{children}</div>
      )}
    </div>
  );
}

/** Who can come, in one line. It opens the ways to sign up. */
export default function DraftWho({ draft, first, isNew, errors, onChange }: Props) {
  const id = useId();
  const [isOpened, setIsOpened] = useState(false);
  const { signUp, spots, signUpLink, isListed } = draft;
  const hasErrors = Object.values(errors).some(Boolean);
  // It stays open once they are put right.
  if (hasErrors && !isOpened) setIsOpened(true);
  const text = textOf(draft);
  const choice = (value: Draft["signUp"]) => ({
    name: id,
    isChosen: signUp === value,
    onChoose: () => onChange({ signUp: value }),
  });

  return (
    <div className="grid grid-cols-[22px_minmax(0,1fr)] items-start">
      <Icon name="people" className="mt-px text-faint" />
      <div className="min-w-0">
        <button
          type="button"
          aria-label={`Who can come: ${text}`}
          aria-expanded={isOpened}
          className="block rounded text-left font-semibold underline-offset-[3px] hover:underline"
          onClick={() => setIsOpened(!isOpened)}
        >
          {text}
        </button>
        {isOpened && (
          <>
            <div
              role="radiogroup"
              aria-label="Who can come"
              className="mt-1.5 border-t border-line pt-1.5"
            >
              <Choice {...choice("none")} title="No sign-up needed" />
              <Choice {...choice("here")} title="Sign up on CMU Cal">
                You'll see guests' names and emails.
                <label className="mt-2 flex items-center gap-2">
                  Spots
                  <input
                    {...describedBy(`${id}-spots`, errors.spots)}
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label="Number of spots"
                    placeholder="No limit"
                    className={`${INPUT} w-[72px] font-semibold text-ink placeholder:font-normal placeholder:text-faint max-md:w-[84px]`}
                    value={spots}
                    onChange={(e) => onChange({ spots: e.target.value })}
                  />
                  {spots.trim() && "with a waitlist"}
                </label>
                <Problem id={`${id}-spots`}>{errors.spots}</Problem>
                <LastDay draft={draft} error={errors.closes} onChange={onChange} />
              </Choice>
              <Choice {...choice("elsewhere")} title="Sign up on another site">
                <input
                  {...describedBy(`${id}-link`, errors.link)}
                  type="url"
                  autoComplete="off"
                  aria-label="Link to sign up"
                  placeholder="https://forms.gle/..."
                  className={`${INPUT} mt-1 w-full text-ink placeholder:text-faint`}
                  value={signUpLink}
                  onChange={(e) => onChange({ signUpLink: e.target.value })}
                />
                <Problem id={`${id}-link`}>{errors.link}</Problem>
              </Choice>
            </div>
            {first.signUp === "here" && signUp !== "here" && (
              <p className="pb-1 text-13 text-muted">
                You'll no longer see who signed up. You can't turn sign-ups back on while people are
                going.
              </p>
            )}
            <div className="mt-1.5 border-t border-line pt-2.5">
              <Switch
                label={
                  <span>
                    <b className="block font-semibold">Only people with the link</b>
                    <span className="block text-13 text-muted">
                      Not listed on CMU Cal
                      {!isNew &&
                        first.isListed &&
                        !isListed &&
                        ". Links you shared before stop working."}
                    </span>
                  </span>
                }
                checked={!isListed}
                onChange={(on) => onChange({ isListed: !on })}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
