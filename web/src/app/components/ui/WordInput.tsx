import type { ComponentProps } from "react";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { buttonClass } from "./Button";

type Props = Omit<ComponentProps<"input">, "type" | "value"> & {
  type: "date" | "time";
  label: string;
  /** YYYY-MM-DD or HH:mm. */
  value: string;
};

function wordsOf(type: Props["type"], value: string) {
  if (type === "time") return value ? formatStart(new Date(`2000-01-01T${value}`)) : "Time";
  // While a year is typed, it is the year 2 first.
  return value >= "2000" ? formatDay(fromKey(value)) : "Date";
}

/** A day or a time in words. While it is changed, the field of the browser lies over it, so that nothing beside it moves. */
export default function WordInput({ label, type, value, ...props }: Props) {
  return (
    <span
      className={`${buttonClass({ variant: "chip", size: "sm" })} relative !text-14 has-[[aria-invalid=true]]:shadow-invalid`}
    >
      <input
        type={type}
        aria-label={label}
        className="absolute inset-y-0 left-0 w-full cursor-pointer rounded-control bg-raised px-[11px] opacity-0 focus:z-10 focus:w-auto focus:min-w-full focus:opacity-100 focus-visible:ring-offset-0 max-md:text-16 [&::-webkit-calendar-picker-indicator]:hidden"
        value={value}
        onClick={(e) => e.currentTarget.showPicker?.()}
        {...props}
      />
      <span aria-hidden className={value ? undefined : "text-faint"}>
        {wordsOf(type, value)}
      </span>
    </span>
  );
}
