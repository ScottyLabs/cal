import { formatDay } from "../../utils/calendarUtils";
import { dayKey } from "../../utils/days";
import type { Session } from "../../utils/session";
import Icon from "../ui/Icon";
import DayNumber, { isToday, weekday } from "./DayNumber";
import DayShape from "./DayShape";
import { useSwipe } from "./useSwipe";

/** Wider for a finger than it looks. */
const ARROW =
  "relative flex items-center justify-center rounded-control text-faint before:absolute before:-inset-x-1.5 before:inset-y-0";

type Props = {
  days: Date[];
  /** YYYY-MM-DD */
  day: string;
  sessions: Session[];
  onDay: (day: Date) => void;
  onWeek: (direction: 1 | -1) => void;
};

/** The week above a day on phones. A finger moves it by a week. */
export default function WeekStrip({ days, day, sessions, onDay, onWeek }: Props) {
  const swipe = useSwipe(onWeek);
  return (
    <div
      className="grid flex-shrink-0 touch-pan-y grid-cols-[26px_repeat(7,1fr)_26px] border-b border-line px-1.5 pb-2"
      {...swipe}
    >
      <button type="button" aria-label="Previous week" className={ARROW} onClick={() => onWeek(-1)}>
        <Icon name="left" size={19} />
      </button>
      {days.map((date) => (
        <button
          key={date.getDay()}
          type="button"
          aria-label={formatDay(date)}
          aria-current={dayKey(date) === day ? "date" : undefined}
          className="flex flex-col items-center rounded-control py-1.5 aria-[current=date]:bg-fill-strong"
          onClick={() => onDay(date)}
        >
          <span
            className={`text-12 leading-[13px] ${isToday(date) ? "font-bold text-now" : "text-faint"}`}
          >
            {weekday(date)[0]}
          </span>
          <DayNumber date={date} className="mb-[3px] text-17 leading-[23px]" />
          <DayShape day={date} sessions={sessions} />
        </button>
      ))}
      <button type="button" aria-label="Next week" className={ARROW} onClick={() => onWeek(1)}>
        <Icon name="right" size={19} />
      </button>
    </div>
  );
}
