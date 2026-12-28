import { useId, useState } from "react";
import type { Answers, Question } from "../../utils/types";
import FormModal from "../FormModal";
import Button from "../ui/Button";
import Field, { inputClass } from "../ui/Field";

// As MAX_ANSWER in the API.
const LONGEST = 200;

type OneProps = { question: Question; value: string; onChange: (value: string) => void };

function One({ question: { text, choices, required }, value, onChange }: OneProps) {
  const id = useId();
  const label = required ? text : `${text} (optional)`;
  if (!choices) {
    return (
      <Field label={label}>
        {(control) => (
          <input
            {...control}
            autoComplete="off"
            maxLength={LONGEST}
            className={inputClass}
            value={value}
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
            aria-pressed={choice === value}
            onClick={() => onChange(choice === value ? "" : choice)}
          >
            {choice}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** What someone chose stays a choice for them, also when the host has others by now. */
const withOwn = (question: Question, own?: string) =>
  question.choices && own && !question.choices.includes(own)
    ? { ...question, choices: [...question.choices, own] }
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
  const [said, setSaid] = useState(first);
  const asked = isEditing ? questions.map((one) => withOwn(one, first[one.id])) : questions;
  const answers = Object.fromEntries(
    asked
      .map(({ id, choices }) => [id, said[id]?.trim() ?? "", choices] as const)
      .filter(([, answer, choices]) => answer && (choices?.includes(answer) ?? true)),
  );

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
          value={said[question.id] ?? ""}
          onChange={(value) => setSaid({ ...said, [question.id]: value })}
        />
      ))}
      <p className="text-muted">The hosts will see your name, email and answers.</p>
    </FormModal>
  );
}
