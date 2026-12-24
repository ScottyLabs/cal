type Props<T extends string> = {
  label: string;
  /** What each is called, the one for everything first. */
  options: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
};

/** One of a few ways to narrow a list. On a phone they scroll sideways. */
export default function Filters<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="no-scrollbar -mt-2 flex gap-x-[18px] overflow-x-auto px-[22px] text-[13.5px] max-md:px-[18px] max-md:text-[15px]"
    >
      {(Object.keys(options) as T[]).map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          className="whitespace-nowrap rounded pb-[11px] pt-2 font-medium text-muted hover:text-ink focus-visible:ring-inset focus-visible:ring-offset-0 aria-pressed:font-bold aria-pressed:text-ink max-md:pb-3"
          onClick={() => onChange(key)}
        >
          {options[key]}
        </button>
      ))}
    </div>
  );
}
