export const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "short" });
export const isToday = (date: Date) => date.toDateString() === new Date().toDateString();

type Props = { date: Date; selected?: boolean; className: string };

/** Solid for the selected day, or for today where no day is selected. */
export default function DayNumber({ date, selected = isToday(date), className }: Props) {
  const color = selected
    ? "bg-solid text-on-solid"
    : `text-ink ${isToday(date) ? "bg-fill-strong" : ""}`;
  return (
    <span
      className={`flex items-center justify-center rounded-full tabular-nums ${className} ${color}`}
    >
      {date.getDate()}
    </span>
  );
}
