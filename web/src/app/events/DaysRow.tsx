import { DayOfWeek, weekday } from "@components/calendar/DayNumber";
import Icon from "@components/ui/Icon";
import { useToday } from "../hooks/useNow";
import { formatDay } from "../utils/calendarUtils";
import { addDays, dayKey, fromKey } from "../utils/days";

const WEEK = 7;
const DAY = 86_400_000;

type Props = {
  /** The one in view, YYYY-MM-DD. */
  day: string;
  onDay: (day: string) => void;
};

const ARROW =
  "flex w-[26px] flex-shrink-0 items-center justify-center rounded-control text-faint hover:text-ink disabled:hidden";

/** The seven days from today on, or the seven after them, above the list and the map. */
export default function DaysRow({ day, onDay }: Props) {
  const today = fromKey(useToday());
  const away = Math.round((fromKey(day).getTime() - today.getTime()) / DAY);
  const first = addDays(today, Math.floor(away / WEEK) * WEEK);
  return (
    <div role="group" aria-label="Days" className="flex gap-0.5 px-[13px] pb-2 pt-1 max-md:px-2">
      <button
        type="button"
        aria-label="Earlier days"
        className={ARROW}
        disabled={away < WEEK}
        onClick={() => onDay(dayKey(addDays(first, -WEEK)))}
      >
        <Icon name="left" size={17} />
      </button>
      {Array.from({ length: WEEK }, (_, i) => addDays(first, i)).map((date) => (
        <button
          key={dayKey(date)}
          type="button"
          aria-label={formatDay(date)}
          aria-current={dayKey(date) === day ? "date" : undefined}
          className="flex h-8 min-w-0 flex-1 items-center justify-center rounded-control hover:bg-fill aria-[current=date]:bg-fill-strong max-md:h-10 max-md:[&_.day-of-week]:flex-col max-md:[&_.day-of-week]:items-center max-md:[&_.day-of-week]:gap-0"
          onClick={() => onDay(dayKey(date))}
        >
          <DayOfWeek date={date} size="text-17 leading-5">
            <span className="narrow max-md:leading-[13px]">{weekday(date)}</span>
          </DayOfWeek>
        </button>
      ))}
      <button
        type="button"
        aria-label="Later days"
        className={ARROW}
        onClick={() => onDay(dayKey(addDays(first, WEEK)))}
      >
        <Icon name="right" size={17} />
      </button>
    </div>
  );
}
