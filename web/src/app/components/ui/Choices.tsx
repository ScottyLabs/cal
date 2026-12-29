import { useId } from "react";

type Choice<T> = {
  value: T;
  title: string;
  /** What it means. */
  line?: string;
  isDisabled?: boolean;
};

type Props<T> = {
  label: string;
  choices: Choice<T>[];
  /** None is chosen when left out. */
  value?: T;
  onChange: (value: T) => void;
};

/** One of a few things that need a sentence each. */
export default function Choices<T>({ label, choices, value: chosen, onChange }: Props<T>) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-2">
      {choices.map(({ value, title, line, isDisabled }) => (
        <label
          key={title}
          className="flex cursor-pointer gap-2.5 rounded-control px-4 py-3 shadow-outline has-[:disabled]:cursor-not-allowed has-[:checked]:shadow-[inset_0_0_0_1.5px_rgb(var(--ink))]"
        >
          <input
            type="radio"
            name={name}
            className="mt-px h-4 w-4 flex-shrink-0 accent-ink"
            checked={chosen === value}
            disabled={isDisabled}
            onChange={() => onChange(value)}
          />
          <span className="min-w-0 break-words">
            <b className={`block font-semibold ${isDisabled ? "text-faint" : ""}`}>{title}</b>
            {line && <span className="block text-muted">{line}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}
