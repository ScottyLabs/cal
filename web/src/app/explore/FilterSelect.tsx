import type { SelectHTMLAttributes } from "react";

/** The small controls beside Explore's switch. */
export const filterClass =
  "h-8 rounded-lg border border-line bg-surface px-2 text-[13px] font-medium text-ink hover:bg-fill max-md:h-11 max-md:text-base";

type FilterSelectProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string };

export default function FilterSelect({ label, ...props }: FilterSelectProps) {
  return (
    <select
      aria-label={label}
      className={`${filterClass} w-[7.5rem] flex-shrink-0 max-md:w-36`}
      {...props}
    />
  );
}
