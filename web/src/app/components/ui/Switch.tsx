import type { ReactNode } from "react";

type Props = { label: ReactNode; checked: boolean; onChange: (checked: boolean) => void };

/** A setting that takes effect at once. */
export default function Switch({ label, checked, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="group flex min-h-10 w-full items-center justify-between gap-3 rounded-[7px] text-left max-md:min-h-11"
      onClick={() => onChange(!checked)}
    >
      {label}
      <span
        aria-hidden
        className="flex h-5 w-[34px] flex-shrink-0 items-center rounded-full bg-fill-strong p-0.5 transition-colors group-aria-checked:bg-ink"
      >
        <span className="h-4 w-4 rounded-full bg-white transition-transform group-aria-checked:translate-x-3.5 dark:group-aria-checked:bg-surface" />
      </span>
    </button>
  );
}
