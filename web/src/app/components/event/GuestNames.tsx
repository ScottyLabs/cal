import { useState } from "react";
import { formatStart } from "../../utils/calendarUtils";
import { onCampus } from "../../utils/clock";
import type { Guest, GuestList, Question } from "../../utils/types";
import Icon from "../ui/Icon";
import { quietLink } from "../ui/links";
import More from "../ui/More";
import { Rows } from "../ui/Row";

/** What was said to each question. With several, each says which one it is about. */
export function Said({
  questions,
  answers,
}: {
  questions: Question[];
  answers: (string | null)[];
}) {
  return questions.map(
    ({ id, text }, i) =>
      answers[i] && (
        <p key={id} className="break-words text-muted">
          {questions.length > 1 && <span className="text-faint">{text} </span>}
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

type Props = Pick<GuestList, "guests" | "questions"> & {
  /** All of them, as of a search. */
  isFound: boolean;
  /** While people can be checked in. */
  onCheck?: (guest: Guest) => void;
};

/** Each with their email, answers, and whether they are here. */
export default function GuestNames({ guests, questions, isFound, onCheck }: Props) {
  const [isAllShown, setIsAll] = useState(false);
  const isAll = isAllShown || isFound;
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
            </div>
            <Said questions={questions} answers={guest.answers} />
          </li>
        ))}
      </Rows>
      <More count={guests.length - shown.length} onClick={() => setIsAll(true)} />
    </>
  );
}
