import { inputClass } from "../ui/Field";

// As in MAX_MESSAGE of the API.
const LONGEST = 500;

/** What the host says to those who hear of a change. */
export default function HostMessage({
  label,
  value,
  onChange,
}: {
  /** What stands above it, if that is not said elsewhere. */
  label?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      {label && <span className="mb-1.5 block text-muted">{label}</span>}
      <textarea
        aria-label={label ? undefined : "Message"}
        rows={label ? 3 : 1}
        maxLength={LONGEST}
        placeholder="Add a message"
        className={`${inputClass} block resize-none [field-sizing:content]`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
