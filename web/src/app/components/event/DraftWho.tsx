import { useId, useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { type Draft, enteredSpots, filledQuestions, isRepeating } from "../../utils/draft";
import {
  beforeStart,
  type Clock,
  dayBefore,
  daysBefore,
  minutesBefore,
  toInstant,
} from "../../utils/when";
import Button, { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import { MenuItem, MenuItems } from "../ui/Menu";
import WordInput from "../ui/WordInput";
import { quietLink } from "../ui/links";
import DraftLine, { describedBy, INPUT, type LineState, Problem, Setting } from "./DraftLine";
import DraftQuestions from "./DraftQuestions";

type Errors = { spots?: string; closes?: string; questions?: string; link?: string };
type Props = {
  draft: Draft;
  /** As it is saved. */
  first: Draft;
  isNew: boolean;
  /** How many go to it from this date on. */
  going?: number;
  errors: Errors;
  line: LineState;
  onChange: (change: Partial<Draft>) => void;
};

const WAYS: Record<Draft["signUp"], string> = {
  none: "Anyone can come",
  here: "Sign up here",
  elsewhere: "Sign up on another site",
};

const LINK_ONLY = "Only people with the link";

/** "Sign-up required, 40 spots, 2 questions, link only" */
function textOf(draft: Draft) {
  const { signUp, isListed } = draft;
  if (signUp === "none") return isListed ? WAYS.none : "Anyone with the link can come";
  const spots = enteredSpots(draft);
  const questions = filledQuestions(draft).length;
  const parts = [
    signUp === "here" ? "Sign-up required" : WAYS.elsewhere,
    signUp === "here" && spots && `${spots} spot${spots === 1 ? "" : "s"}`,
    signUp === "here" && questions > 0 && `${questions} question${questions === 1 ? "" : "s"}`,
    !isListed && "link only",
  ];
  return parts.filter(Boolean).join(", ");
}

const FIVE_PM = "17:00";

/** Five in the afternoon of the day before, or if that has passed, when it starts. */
function usualLastDay({ when, timeZone }: Draft) {
  const clock = { date: dayBefore(when, 1), time: FIVE_PM };
  return new Date(toInstant(clock, timeZone)) > new Date() ? minutesBefore(when, clock) : 0;
}

type LastDayProps = Pick<Props, "draft" | "onChange"> & {
  error?: string;
  /** While a field is empty, there is no moment to work it out from. */
  typed: Clock;
  onType: (clock: Clock) => void;
};

/** Until when people can sign up. */
function LastDay({ draft, error, typed, onType, onChange }: LastDayProps) {
  const id = useId();
  const { when, closes, timeZone } = draft;
  if (!when.startDate) return null;

  if (closes === null) {
    return (
      <Setting name="Deadline">
        <Button
          variant="chip"
          size="sm"
          aria-label="Deadline: None"
          onClick={() => onChange({ closes: usualLastDay(draft) })}
        >
          None
        </Button>
      </Setting>
    );
  }

  const clock = closes === "" ? typed : beforeStart(when, closes);
  const { date, time } = clock;
  const type = (change: Partial<Clock>) => {
    const next = { ...clock, ...change };
    onType(next);
    // While a year is typed, it is the year 2 first.
    onChange({ closes: next.date >= "2000" && next.time ? minutesBefore(when, next) : "" });
  };
  const field = describedBy(id, error);
  const isPast =
    closes !== "" && !isRepeating(draft) && new Date(toInstant(clock, timeZone)) < new Date();

  return (
    <div>
      <Setting name="Deadline">
        {isRepeating(draft) ? (
          <>
            <input
              {...field}
              inputMode="numeric"
              autoComplete="off"
              aria-label="Days before each date"
              className={`${INPUT} w-[44px]`}
              value={date && daysBefore(when, date)}
              onChange={(e) =>
                type({
                  date: /^\d{1,3}$/.test(e.target.value)
                    ? dayBefore(when, Number(e.target.value))
                    : "",
                })
              }
            />
            {date && daysBefore(when, date) === 1 ? "day" : "days"} before,
          </>
        ) : (
          <WordInput
            {...field}
            type="date"
            label="Deadline date"
            max={when.startDate}
            value={date}
            onChange={(e) => type({ date: e.target.value })}
          />
        )}
        <WordInput
          {...field}
          type="time"
          label="Deadline time"
          value={time}
          onChange={(e) => type({ time: e.target.value })}
        />
        <button
          type="button"
          aria-label="Remove deadline"
          className={quietLink}
          onClick={() => onChange({ closes: null })}
        >
          Remove
        </button>
      </Setting>
      <Problem id={id}>{error}</Problem>
      {!error && isPast && <p className="mt-1.5 text-now">This deadline has passed</p>}
    </div>
  );
}

/** Who can come, how they sign up, and who can find it. */
export default function DraftWho({
  draft,
  first,
  isNew,
  going = 0,
  errors,
  line,
  onChange,
}: Props) {
  const id = useId();
  const [typed, setTyped] = useState<Clock>({ date: "", time: "" });
  // They were not told that the hosts would see their names.
  const isTooLate = first.signUp !== "here" && going > 0;
  const { signUp, spots, questions, signUpLink, isListed } = draft;
  const asked = filledQuestions(draft);
  const isAnyGone = first.questions.some(({ id }) => asked.every((question) => question.id !== id));
  const audience = isListed ? "Everyone" : LINK_ONLY;

  return (
    <DraftLine {...line} icon="people" label="Who can come" text={textOf(draft)}>
      <div role="group" aria-label="Who can come" className="flex flex-wrap gap-1.5">
        {(Object.keys(WAYS) as Draft["signUp"][]).map((way) => (
          <Button
            key={way}
            variant="chip"
            size="sm"
            aria-pressed={signUp === way}
            disabled={way === "here" && isTooLate}
            onClick={() => onChange({ signUp: way })}
          >
            {WAYS[way]}
          </Button>
        ))}
      </div>
      {isTooLate && <p className="mt-2.5">You can't add sign-ups once people are going.</p>}
      {first.signUp === "here" && signUp !== "here" && (
        <p className="mt-2.5">
          You'll no longer see who signed up. You can't turn sign-ups back on while people are
          going.
        </p>
      )}
      <div className="mt-3 grid gap-2.5">
        {signUp === "here" && (
          <>
            <p>
              {asked.length > 0
                ? "You'll see guests' names, emails and answers."
                : "You'll see guests' names and emails."}
            </p>
            <div>
              <Setting name={spots.trim() ? "Spots, with a waitlist" : "Spots"}>
                <input
                  {...describedBy(`${id}-spots`, errors.spots)}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label="Number of spots"
                  placeholder="No limit"
                  className={`${INPUT} w-[76px] text-right max-md:w-[88px]`}
                  value={spots}
                  onChange={(e) => onChange({ spots: e.target.value })}
                />
              </Setting>
              <Problem id={`${id}-spots`}>{errors.spots}</Problem>
            </div>
            <LastDay
              draft={draft}
              error={errors.closes}
              typed={typed}
              onType={setTyped}
              onChange={onChange}
            />
            <DraftQuestions
              questions={questions}
              error={errors.questions}
              onChange={(questions) => onChange({ questions })}
            />
            {!isNew && isAnyGone && <p>Answers to a question you remove are deleted.</p>}
          </>
        )}
        {signUp === "elsewhere" && (
          <div>
            <input
              {...describedBy(`${id}-link`, errors.link)}
              type="url"
              autoComplete="off"
              aria-label="Link to sign up"
              placeholder="https://forms.gle/..."
              className={`${INPUT} w-full`}
              value={signUpLink}
              onChange={(e) => onChange({ signUpLink: e.target.value })}
            />
            <Problem id={`${id}-link`}>{errors.link}</Problem>
          </div>
        )}
        <Setting name="Who can see it">
          <Menu>
            <MenuButton
              aria-label={`Who can see it: ${audience}`}
              className={buttonClass({ variant: "chip", size: "sm" })}
            >
              {audience}
            </MenuButton>
            <MenuItems>
              {[true, false].map((everyone) => (
                <MenuItem key={String(everyone)} onClick={() => onChange({ isListed: everyone })}>
                  {everyone ? "Everyone" : LINK_ONLY}
                  {isListed === everyone && <Icon name="check" className="ml-auto" />}
                </MenuItem>
              ))}
            </MenuItems>
          </Menu>
        </Setting>
        {!isListed && (
          <p>
            {!isNew && first.isListed
              ? "Not listed on CMU Cal. Links you shared before stop working."
              : "Not listed on CMU Cal. You can list it later, and the link stays the same."}
          </p>
        )}
      </div>
    </DraftLine>
  );
}
