import { type ReactNode, useId } from "react";
import type { Draft } from "../../utils/draft";
import { isKind, type Kind, KIND_NAMES, withKind } from "../../utils/kinds";
import Button from "../ui/Button";
import { inputClass } from "../ui/Field";
import DraftLine, { describedBy, type LineState, Problem } from "./DraftLine";

type Props = {
  draft: Draft;
  error?: string;
  line: LineState;
  onChange: (change: Partial<Draft>) => void;
};

const KINDS = Object.keys(KIND_NAMES) as Kind[];

/** What it is about, and what kind of event that is. Closed, it is the first lines of that. */
export default function DraftAbout({ draft, error, line, onChange }: Props) {
  const id = useId();
  const { description, topics } = draft;
  const text = description.trim();
  const kinds = KINDS.filter((kind) => isKind(topics, kind));
  let shown: ReactNode = <span className="line-clamp-3 font-normal">{text}</span>;
  if (!text) shown = "Add a description";
  else if (line.isOpen) shown = "Description";
  return (
    <DraftLine
      {...line}
      icon="course"
      label="Description"
      text={shown}
      isSet={!!text}
      notes={
        !line.isOpen &&
        !draft.find &&
        kinds.length > 0 && <p>{kinds.map((kind) => KIND_NAMES[kind]).join(", ")}</p>
      }
    >
      <textarea
        {...describedBy(id, error)}
        autoFocus={!line.hasError}
        aria-label="Description"
        rows={4}
        className={`${inputClass} block resize-none [field-sizing:content]`}
        value={description}
        onChange={(e) => onChange({ description: e.target.value })}
      />
      <Problem id={id}>{error}</Problem>
      {/* It is not an event yet. */}
      {!draft.find && (
        <div role="group" aria-label="Kind of event" className="mt-2 flex flex-wrap gap-1.5">
          {KINDS.map((kind) => {
            const isOn = kinds.includes(kind);
            return (
              <Button
                key={kind}
                variant="chip"
                size="sm"
                aria-pressed={isOn}
                onClick={() => onChange({ topics: withKind(topics, kind, !isOn) })}
              >
                {KIND_NAMES[kind]}
              </Button>
            );
          })}
        </div>
      )}
    </DraftLine>
  );
}
