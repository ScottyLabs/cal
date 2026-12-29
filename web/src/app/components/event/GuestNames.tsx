import { type ReactNode, useState } from "react";
import { formatStart } from "../../utils/calendarUtils";
import { onCampus } from "../../utils/clock";
import type { Guest, Question } from "../../utils/types";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { quietLink } from "../ui/links";
import More from "../ui/More";
import { Rows } from "../ui/Row";
import { picksOf } from "./guests";

/** Two questions can have the same answer, "Yes" or any text, so that it does not say which one it is about. */
function canMix(questions: Question[]) {
  const possible = questions.flatMap(({ choices }) => choices ?? [""]);
  return new Set(possible).size < possible.length;
}

type SaidProps = { questions: Question[]; answers: ReactNode[]; withQuestions: boolean };

/** What was said to each question. */
export function Said({ questions, answers, withQuestions }: SaidProps) {
  return questions.map(
    ({ id, text }, i) =>
      answers[i] && (
        <p key={id} className="break-words text-muted">
          <span className={withQuestions ? "text-faint" : "sr-only"}>{text} </span>
          {answers[i]}
        </p>
      ),
  );
}

/** At the end of a row: that they are here, since when, and the way back. Once check-in is over, only who came. */
function Here({ guest: { name, here }, onCheck }: { guest: Guest; onCheck?: () => void }) {
  const look = `${quietLink} col-start-2 row-start-1 gap-1`;
  const time = here && formatStart(onCampus(here));
  const mark = time ? (
    <>
      <Icon name="check" size={14} />
      {time}
    </>
  ) : (
    "Check in"
  );
  if (!onCheck) {
    return (
      time && (
        <span className={`${look} pointer-events-none`}>
          <span className="sr-only">Checked in at</span>
          {mark}
        </span>
      )
    );
  }
  return (
    <button
      type="button"
      aria-pressed={!!here}
      aria-label={time ? `${name}, checked in at ${time}` : `Check in ${name}`}
      className={`${look} ${here ? "!text-ink" : ""}`}
      onClick={onCheck}
    >
      {mark}
    </button>
  );
}

const SHOWN = 4;

type Props = {
  guests: Guest[];
  questions: Question[];
  /** All of them, as of a search. */
  isFound: boolean;
  /** While people can be checked in. */
  onCheck?: (guest: Guest) => void;
  /** Before that. */
  onRemove?: (guest: Guest) => void;
};

/** Each with their email, answers, and whether they are here. */
export default function GuestNames({ guests, questions, isFound, onCheck, onRemove }: Props) {
  const [isAllShown, setIsAll] = useState(false);
  const isAll = isAllShown || isFound;
  const withQuestions = canMix(questions);
  const shown = isAll ? guests : guests.slice(0, SHOWN);
  return (
    <>
      <Rows>
        {shown.map((guest) => (
          <li key={guest.id} className="[&>p:last-child]:pb-2">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 pb-1 pt-[7px] last:pb-[7px] max-md:pt-2.5 max-md:last:pb-2.5">
              <span className="min-w-0 truncate font-semibold">{guest.name}</span>
              <a
                href={`mailto:${guest.email}`}
                className={`${quietLink} col-start-1 !block min-w-0 truncate`}
              >
                {guest.email}
              </a>
              <Here guest={guest} onCheck={onCheck && (() => onCheck(guest))} />
              {onRemove && (
                <Button
                  variant="faint"
                  size="icon"
                  className="col-start-2 row-span-2 row-start-1 -mr-2"
                  aria-label={`Remove ${guest.name}`}
                  onClick={() => onRemove(guest)}
                >
                  <Icon name="close" size={14} />
                </Button>
              )}
            </div>
            <Said
              questions={questions}
              answers={guest.answers.map((said) => picksOf(said).join(", "))}
              withQuestions={withQuestions}
            />
          </li>
        ))}
      </Rows>
      <More count={guests.length - shown.length} onClick={() => setIsAll(true)} />
    </>
  );
}
