export const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "short" });
export const isToday = (date: Date) => date.toDateString() === new Date().toDateString();

/** Red for today. */
export default function DayNumber({ date, className }: { date: Date; className: string }) {
  return (
    <span className={`num ${isToday(date) ? "text-now" : "text-ink"} ${className}`}>
      {date.getDate()}
    </span>
  );
}
