import { type KeyboardEvent, useId, useState } from "react";
import { LONGEST, MOST_CHOICES, MOST_QUESTIONS, newQuestion } from "../../utils/draft";
import type { Question } from "../../utils/types";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import OneOf from "../ui/OneOf";
import { quietLink } from "../ui/links";
import { describedBy, INPUT, Problem, Setting } from "./DraftLine";

const COUNTS = { one: "One answer", several: "Several answers" };
const NEEDS = { optional: "Optional", required: "Required" };

type ChoicesProps = {
  choices: string[];
  onChange: (choices: string[]) => void;
};

/** Typed one after the other. Enter adds one, and so does going on to something else. */
function Choices({ choices, onChange }: ChoicesProps) {
  const [typed, setTyped] = useState("");
  const add = () => {
    const choice = typed.trim();
    const isThere = choices.some((one) => one.toLowerCase() === choice.toLowerCase());
    if (choice && !isThere) onChange([...choices, choice]);
    setTyped("");
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !typed.trim()) return;
    // Enter in an empty field closes the line, and Escape always does.
    if (e.key === "Enter") e.preventDefault();
    if (e.key === "Enter" || e.key === "Escape") add();
  };
  return (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {choices.map((choice) => (
        <Button
          key={choice}
          variant="chip"
          size="sm"
          aria-label={`Remove ${choice}`}
          onClick={() => onChange(choices.filter((one) => one !== choice))}
        >
          {choice}
          <Icon name="close" size={12} className="text-faint" />
        </Button>
      ))}
      {choices.length < MOST_CHOICES && (
        <input
          autoComplete="off"
          aria-label="Add a choice"
          placeholder={choices.length > 0 ? "Add a choice" : "Any answer, or add choices"}
          maxLength={LONGEST.choice}
          className={`${INPUT} w-[112px] grow`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={add}
        />
      )}
    </div>
  );
}

type OneProps = {
  question: Question;
  number: number;
  error?: string;
  onChange: (change: Partial<Question>) => void;
  onRemove: () => void;
};

/** The words below it are the one thing there is to choose: with choices how many, and else whether it can be left out. One of several choices can always be none. */
function One({ question, number, error, onChange, onRemove }: OneProps) {
  const id = useId();
  const { text, choices, several, required } = question;
  return (
    <div className="pb-1.5">
      <div className="flex items-center gap-3">
        <input
          {...describedBy(id, error)}
          autoFocus={!text}
          autoComplete="off"
          aria-label={`Question ${number}`}
          placeholder="Dietary needs?"
          maxLength={LONGEST.question}
          className={`${INPUT} flex-1`}
          value={text}
          onChange={(e) => onChange({ text: e.target.value })}
        />
        <button
          type="button"
          aria-label={`Remove question ${number}`}
          className={quietLink}
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
      <Problem id={id}>{error}</Problem>
      <Choices
        choices={choices ?? []}
        onChange={(next) => {
          if (next.length === 0) onChange({ choices: null, several: false, required: false });
          else onChange({ choices: next, ...(!choices && { required: true }) });
        }}
      />
      {choices ? (
        <OneOf
          label={`How many answers to question ${number}`}
          options={COUNTS}
          value={several ? "several" : "one"}
          className="gap-3"
          onChange={(count) =>
            onChange({ several: count === "several", required: count === "one" })
          }
        />
      ) : (
        <OneOf
          label={`Whether question ${number} needs an answer`}
          options={NEEDS}
          value={required ? "required" : "optional"}
          className="gap-3"
          onChange={(need) => onChange({ required: need === "required" })}
        />
      )}
    </div>
  );
}

type Props = {
  questions: Question[];
  /** Of those that have choices and no text. */
  error?: string;
  onChange: (questions: Question[]) => void;
};

/** What people are asked when they sign up. */
export default function DraftQuestions({ questions, error, onChange }: Props) {
  return (
    <>
      <Setting name="Questions">
        {questions.length < MOST_QUESTIONS && (
          <Button
            variant="chip"
            size="sm"
            aria-label="Add a question"
            onClick={() => onChange([...questions, newQuestion()])}
          >
            Add
          </Button>
        )}
      </Setting>
      {questions.map((question, i) => (
        <One
          key={question.id}
          question={question}
          number={i + 1}
          error={question.choices && !question.text.trim() ? error : undefined}
          onChange={(change) =>
            onChange(questions.map((one) => (one === question ? { ...one, ...change } : one)))
          }
          onRemove={() => onChange(questions.filter((one) => one !== question))}
        />
      ))}
    </>
  );
}
