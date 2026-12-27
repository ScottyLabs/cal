import { campusNow } from "../../utils/clock";
export const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "short" });
export const isToday = (date: Date) => date.toDateString() === campusNow().toDateString();

type Props = { date: Date; className: string; isPast?: boolean };

/** Red for today. */
export default function DayNumber({ date, className, isPast }: Props) {
  const look = isToday(date)
    ? "font-bold text-now"
    : isPast
      ? "font-normal text-faint"
      : "font-semibold text-ink";
  return <span className={`tracking-snug condensed ${look} ${className}`}>{date.getDate()}</span>;
}
