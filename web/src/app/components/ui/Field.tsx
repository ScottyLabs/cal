import { useId, type ComponentPropsWithRef, type ReactElement, type ReactNode } from "react";
import { FiSearch } from "react-icons/fi";

const controlClass =
  "w-full rounded-lg border px-3 py-2 text-base text-ink placeholder:text-muted disabled:opacity-60 max-md:min-h-11 md:text-sm";

/** Text inputs, selects and textareas. 16px on phones, so iOS does not zoom in on focus. */
export const inputClass = `${controlClass} border-line bg-surface`;

type FieldProps = {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: (control: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: true;
  }) => ReactElement;
};

/** A label above a control, with its error in place of the hint. */
export default function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": note ? `${id}-note` : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {note && (
        <p
          id={`${id}-note`}
          className={`mt-1.5 text-[13px] ${error ? "text-danger-text" : "text-muted"}`}
        >
          {note}
        </p>
      )}
    </div>
  );
}

/** `label` names it for screen readers; the placeholder is what people see. */
export function SearchInput({
  label,
  className = "",
  ...props
}: ComponentPropsWithRef<"input"> & { label: string }) {
  return (
    <div className={`relative ${className}`}>
      <FiSearch
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
      />
      <input
        type="search"
        aria-label={label}
        className={`${controlClass} border-transparent bg-fill pl-9`}
        {...props}
      />
    </div>
  );
}
