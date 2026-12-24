import { useId, type ComponentPropsWithRef, type ReactElement, type ReactNode } from "react";
import Icon from "./Icon";

/** Text inputs, selects and textareas. 16px on phones, so iOS does not zoom in on focus. */
export const inputClass =
  "w-full min-h-9 rounded-[7px] bg-fill px-3 py-2 text-ink placeholder:text-faint disabled:opacity-60 aria-[invalid=true]:shadow-[inset_0_0_0_1px_rgb(var(--now))] max-md:min-h-10 max-md:text-base";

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
      <Icon
        name="search"
        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
      />
      <input
        type="search"
        aria-label={label}
        className="h-[34px] w-full rounded-[7px] bg-fill pl-[34px] pr-2.5 text-ink placeholder:text-faint max-md:text-base"
        {...props}
      />
    </div>
  );
}
