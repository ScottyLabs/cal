import { useId, useState } from "react";
import type { Answers, Question, Said } from "../../utils/types";
import FormModal from "../FormModal";
import Button from "../ui/Button";
import Field, { inputClass } from "../ui/Field";
import { picksOf } from "./guests";

// As MAX_ANSWER in the API.
const LONGEST = 200;

type OneProps = { question: Question; said?: Said; onChange: (said: Said) => void };

function One({ question, said, onChange }: OneProps) {
  const { text, choices, several, required } = question;
  const id = useId();
  const picks = picksOf(said);
  let label = required ? text : `${text} (optional)`;
  if (several) label = `${text} (select all that apply)`;
  const toggle = (choice: string) => {
    const others = several ? picks.filter((pick) => pick !== choice) : [];
    onChange(picks.includes(choice) ? others : [...others, choice]);
  };
  if (!choices) {
    return (
      <Field label={label}>
        {(control) => (
          <input
            {...control}
            autoComplete="off"
            maxLength={LONGEST}
            className={inputClass}
            value={picks[0] ?? ""}
            onChange={(e) => onChange(e.target.value)}
          />
        )}
      </Field>
    );
  }
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="mb-1.5 font-semibold">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {choices.map((choice) => (
          <Button
            key={choice}
            variant="chip"
            size="sm"
            aria-pressed={picks.includes(choice)}
            onClick={() => toggle(choice)}
          >
            {choice}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** What someone chose stays a choice for them, also when the host has others by now. */
const withOwn = (question: Question, own?: Said) =>
  question.choices
    ? { ...question, choices: [...new Set([...question.choices, ...picksOf(own)])] }
    : question;

type Props = {
  title: string;
  submit: string;
  questions: Question[];
  /** What they said before. */
  first: Answers;
  /** They signed up already. */
  isEditing: boolean;
  onSubmit: (answers: Answers) => Promise<void>;
  onClose: () => void;
};

/** The questions of the host, before someone signs up or to change what they said. */
export default function Questions(props: Props) {
  const { title, submit, questions, first, isEditing, onSubmit, onClose } = props;
  // The host wants one answer now where they gave several, so they choose again.
  const mayStay = ({ id, several }: Question) => several || picksOf(first[id]).length < 2;
  const [said, setSaid] = useState<Answers>(() =>
    Object.fromEntries(
      questions.filter(mayStay).flatMap(({ id }) => (first[id] ? [[id, first[id]]] : [])),
    ),
  );
  const asked = isEditing ? questions.map((one) => withOwn(one, first[one.id])) : questions;
  const answers: Answers = {};
  for (const { id, choices, several } of asked) {
    const picks = picksOf(said[id])
      .map((pick) => pick.trim())
      .filter((pick) => pick && (choices?.includes(pick) ?? true));
    if (picks.length > 0) answers[id] = several ? picks : picks[0]!;
  }

  return (
    <FormModal
      title={title}
      submit={submit}
      disabled={asked.some(({ id, required }) => required && !answers[id])}
      onFail={() => "Couldn't save your change. Try again."}
      onClose={onClose}
      onSubmit={() => onSubmit(answers)}
    >
      {asked.map((question) => (
        <One
          key={question.id}
          question={question}
          said={said[question.id]}
          onChange={(picks) => setSaid({ ...said, [question.id]: picks })}
        />
      ))}
      <p className="text-muted">The hosts will see your name, email and answers.</p>
    </FormModal>
  );
}
