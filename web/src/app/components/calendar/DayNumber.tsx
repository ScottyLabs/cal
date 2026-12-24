export const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "short" });
export const isToday = (date: Date) => date.toDateString() === new Date().toDateString();

type Props = { date: Date; className: string; isPast?: boolean };

/** Red for today. */
export default function DayNumber({ date, className, isPast }: Props) {
  const look = isToday(date)
    ? "font-bold text-now"
    : isPast
      ? "font-normal text-faint"
      : "font-semibold text-ink";
  return (
    <span className={`tracking-[-0.01em] [font-stretch:80%] ${look} ${className}`}>
      {date.getDate()}
    </span>
  );
}
