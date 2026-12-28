type Props<T extends string> = {
  label: string;
  /** What each is called. */
  options: Record<T, string>;
  /** None is chosen when left out. */
  value?: T;
  onChange: (value: T) => void;
  className?: string;
};

/** One of a few ways to see or do something, as words. The chosen one is bold. */
export default function OneOf<T extends string>(props: Props<T>) {
  const { label, options, value, onChange, className = "gap-4" } = props;
  return (
    <div role="group" aria-label={label} className={`flex ${className}`}>
      {(Object.keys(options) as T[]).map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          className="-mx-1 h-8 whitespace-nowrap px-1 rounded font-medium text-muted hover:text-ink focus-visible:ring-inset focus-visible:ring-offset-0 aria-pressed:font-bold aria-pressed:text-ink max-md:h-10"
          onClick={() => onChange(key)}
        >
          {options[key]}
        </button>
      ))}
    </div>
  );
}
