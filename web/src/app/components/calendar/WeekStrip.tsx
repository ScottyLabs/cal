import { FiChevronLeft, FiChevronRight } from "react-icons/fi";
import { formatDay } from "../../utils/calendarUtils";
import { dayKey } from "../../utils/days";
import type { Session } from "../../utils/session";
import DayNumber, { isToday, weekday } from "./DayNumber";
import DayShape from "./DayShape";
import { useSwipe } from "./useSwipe";

const ARROW = "flex w-[26px] items-center justify-center rounded-lg text-faint";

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
      className="flex flex-shrink-0 touch-pan-y border-b border-line px-1.5 pb-2"
      {...swipe}
    >
      <button
        type="button"
        aria-label="Previous week"
        className={ARROW}
        onClick={() => onWeek(-1)}
      >
        <FiChevronLeft aria-hidden size={18} />
      </button>
      {days.map((date) => (
        <button
          key={date.getDay()}
          type="button"
          aria-label={formatDay(date)}
          aria-current={dayKey(date) === day ? "date" : undefined}
          className="flex flex-1 flex-col items-center rounded-lg py-1.5 aria-[current=date]:bg-fill-strong"
          onClick={() => onDay(date)}
        >
          <span
            className={`text-[11.5px] leading-[13px] ${isToday(date) ? "font-bold text-now" : "text-faint"}`}
          >
            {weekday(date)[0]}
          </span>
          <DayNumber date={date} className="mb-[3px] text-lg leading-[23px]" />
          <DayShape day={date} sessions={sessions} />
        </button>
      ))}
      <button type="button" aria-label="Next week" className={ARROW} onClick={() => onWeek(1)}>
        <FiChevronRight aria-hidden size={18} />
      </button>
    </div>
  );
}
