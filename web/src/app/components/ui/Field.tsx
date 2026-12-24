import { useId, type ComponentPropsWithRef, type ReactElement, type ReactNode } from "react";
import { FiSearch } from "react-icons/fi";

/** Text inputs, selects and textareas. 16px on phones, so iOS does not zoom in on focus. */
export const inputClass =
  "w-full min-h-9 rounded-[7px] bg-fill px-3 py-2 text-ink placeholder:text-faint disabled:opacity-60 aria-[invalid=true]:shadow-[inset_0_0_0_1px_rgb(var(--now))] max-md:min-h-11 max-md:text-base";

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
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": note ? `${id}-note` : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 ${error ? "text-now" : "text-muted"}`}>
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
        className="pointer-events-none absolute left-3 top-1/2 h-[15px] w-[15px] -translate-y-1/2 text-faint"
      />
      <input type="search" aria-label={label} className={`${inputClass} pl-9`} {...props} />
    </div>
  );
}
