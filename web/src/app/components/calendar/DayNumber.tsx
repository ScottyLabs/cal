import type { ReactNode } from "react";
import { formatDay } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";

export const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "short" });
export const isToday = (date: Date) => date.toDateString() === campusNow().toDateString();

type NumberProps = { date: Date; /** Of the number. */ size?: string; isPast?: boolean };

/** Red for today. */
export default function DayNumber({ date, size = "text-20 leading-[18px]", isPast }: NumberProps) {
  const look = isToday(date)
    ? "font-bold text-now"
    : isPast
      ? "font-normal text-faint"
      : "font-semibold text-ink";
  return <span className={`tracking-snug condensed ${look} ${size}`}>{date.getDate()}</span>;
}

type DayProps = NumberProps & {
  /** Where there is no room beside the number. */
  isUnder?: boolean;
  /** In place of its short name. */
  children?: ReactNode;
};

/** A day of a week: its number, then its name. */
export function DayOfWeek({ date, size, isPast, isUnder, children = weekday(date) }: DayProps) {
  const color = isToday(date) ? "font-bold text-now" : isPast ? "text-faint" : "text-muted";
  return (
    <span
      className={`day-of-week flex ${isUnder ? "flex-col text-12 leading-[13px]" : "items-baseline gap-1.5 max-md:gap-1"} ${color}`}
    >
      <DayNumber date={date} size={size} isPast={isPast} />
      <span>{children}</span>
    </span>
  );
}

type MarkProps = {
  date: Date;
  /** Of the row above. The same day is not drawn again. */ above?: Date;
};

/** The date of a row, for its `when`: with the month when that is another one. */
export function DateMark({ date, above }: MarkProps) {
  const said = <span className="sr-only">{formatDay(date)}</span>;
  if (above?.toDateString() === date.toDateString()) return said;
  const isThisMonth = date.getMonth() === campusNow().getMonth();
  return (
    <>
      {said}
      <span aria-hidden>
        <DayOfWeek date={date} isUnder>
          {weekday(date)}
          {!isThisMonth && (
            <span className="block">{date.toLocaleDateString("en-US", { month: "short" })}</span>
          )}
        </DayOfWeek>
      </span>
    </>
  );
}
