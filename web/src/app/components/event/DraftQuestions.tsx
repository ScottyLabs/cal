import { type KeyboardEvent, useState } from "react";
import { LONGEST, MOST_CHOICES, MOST_QUESTIONS, newQuestion } from "../../utils/draft";
import type { Question } from "../../utils/types";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import OneOf from "../ui/OneOf";
import { quietLink } from "../ui/links";
import { describedBy, INPUT, Problem, Setting } from "./DraftLine";

const KINDS = { any: "Any answer", choices: "Choices" };
const NEEDS = { optional: "Optional", required: "Required" };

type ChoicesProps = {
  id: string;
  choices: string[];
  error?: string;
  onChange: (choices: string[]) => void;
};

/** Typed one after the other. Enter adds one, and so does going on to something else. */
function Choices({ id, choices, error, onChange }: ChoicesProps) {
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
    <div>
      <div className="flex flex-wrap gap-1.5">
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
            {...describedBy(id, error)}
            autoComplete="off"
            aria-label="Add a choice"
            placeholder="Add a choice"
            maxLength={LONGEST.choice}
            className={`${INPUT} w-[112px] grow`}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={add}
          />
        )}
      </div>
      <Problem id={id}>{error}</Problem>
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

function One({ question, number, error, onChange, onRemove }: OneProps) {
  const { id, text, choices, required } = question;
  // Those from before, for someone who looks at the other kind.
  const [kept, setKept] = useState<string[]>([]);
  return (
    <div className="pb-1.5">
      <div className="flex items-center gap-3">
        <input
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
      <div className="flex flex-wrap justify-between gap-x-4">
        <OneOf
          label={`Kind of answer to question ${number}`}
          options={KINDS}
          value={choices ? "choices" : "any"}
          className="gap-3"
          onChange={(kind) => {
            if (choices) setKept(choices);
            onChange({ choices: kind === "any" ? null : (choices ?? kept) });
          }}
        />
        <OneOf
          label={`Whether question ${number} needs an answer`}
          options={NEEDS}
          value={required ? "required" : "optional"}
          className="gap-3"
          onChange={(need) => onChange({ required: need === "required" })}
        />
      </div>
      {choices && (
        <Choices
          id={`choices-${id}`}
          choices={choices}
          error={text.trim() && choices.length === 0 ? error : undefined}
          onChange={(choices) => onChange({ choices })}
        />
      )}
    </div>
  );
}

type Props = {
  questions: Question[];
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
          error={error}
          onChange={(change) =>
            onChange(questions.map((one) => (one === question ? { ...one, ...change } : one)))
          }
          onRemove={() => onChange(questions.filter((one) => one !== question))}
        />
      ))}
    </>
  );
}
