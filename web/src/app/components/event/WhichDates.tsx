import { useId } from "react";
import { onlyOn } from "../../utils/dates";

type Props = {
  /** The one that is open. */
  day: string;
  only: boolean;
  onChange: (only: boolean) => void;
  /** Why it has to be all of them. */
  notOnly?: string;
  /** What happens to that one, and to all of them. */
  about?: { only: string; later: string };
};

/** Whether something is for one date of an event, or for all later ones too. */
export default function WhichDates({ day, only, onChange, notOnly, about }: Props) {
  const name = useId();
  const choices = [
    { value: true, title: onlyOn(day), line: notOnly ?? about?.only },
    { value: false, title: "This and all later dates", line: about?.later },
  ];
  return (
    <div role="radiogroup" aria-label="Which dates" className="grid gap-2">
      {choices.map(({ value, title, line }) => (
        <label
          key={title}
          className="flex cursor-pointer gap-2.5 rounded-control px-4 py-3 shadow-outline has-[:disabled]:cursor-not-allowed has-[:checked]:shadow-[inset_0_0_0_1.5px_rgb(var(--ink))]"
        >
          <input
            type="radio"
            name={name}
            className="mt-px h-4 w-4 flex-shrink-0 accent-ink"
            checked={only === value}
            disabled={value && !!notOnly}
            onChange={() => onChange(value)}
          />
          <span className="min-w-0 break-words">
            <b className={`block font-semibold ${value && notOnly ? "text-faint" : ""}`}>{title}</b>
            {line && <span className="block text-muted">{line}</span>}
          </span>
        </label>
      ))}
    </div>
  );
}
