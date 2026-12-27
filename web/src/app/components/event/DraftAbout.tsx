import { type ReactNode, useId } from "react";
import { inputClass } from "../ui/Field";
import DraftLine, { describedBy, type LineState, Problem } from "./DraftLine";

type Props = {
  value: string;
  error?: string;
  line: LineState;
  onChange: (description: string) => void;
};

/** What it is about. Closed, it is the first lines of that. */
export default function DraftAbout({ value, error, line, onChange }: Props) {
  const id = useId();
  const text = value.trim();
  let shown: ReactNode = <span className="line-clamp-3 font-normal">{text}</span>;
  if (!text) shown = "Add a description";
  else if (line.isOpen) shown = "Description";
  return (
    <DraftLine {...line} icon="course" label="Description" text={shown} isSet={!!text}>
      <textarea
        {...describedBy(id, error)}
        autoFocus={!line.hasError}
        aria-label="Description"
        rows={4}
        className={`${inputClass} block resize-none [field-sizing:content]`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <Problem id={id}>{error}</Problem>
    </DraftLine>
  );
}
