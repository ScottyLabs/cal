import { useCalendar } from "~/context/CalendarContext";
import { type AcademicDate, goesOn, stretchesIn } from "../../utils/academicDates";
import { formatDay } from "../../utils/calendarUtils";
import { dayKey } from "../../utils/days";

type RowProps = { days: Date[]; now: Date; onDay: (day: Date) => void };

/** Under the names of the days: a break is one line over all of its days. The day says what a deadline means. */
export function DatesRow({ days, now, onDay }: RowProps) {
  const stretches = stretchesIn(days, useCalendar().academicDates);
  if (stretches.length === 0) return null;
  return (
    <div className="hours-row pb-[7px]">
      <div
        className="grid min-w-0 flex-1 grid-flow-row-dense gap-y-0.5"
        style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
      >
        {stretches.map(({ name, from, to }) => (
          <button
            key={`${name} ${from}`}
            type="button"
            aria-label={[name, formatDay(days[from]!), to > from && `to ${formatDay(days[to]!)}`]
              .filter(Boolean)
              .join(", ")}
            title={name}
            className={`academic-date ${dayKey(days[to]!) < dayKey(now) ? "text-faint" : "text-ink"}`}
            style={{ gridColumn: `${from + 1} / ${to + 2}` }}
            onClick={() => onDay(days[from]!)}
          >
            <span className={to > from ? "truncate" : "line-clamp-2"}>{name}</span>
            {to > from && <i aria-hidden />}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The first line of a day in a month. Only the first day of a break has its name. */
export function DatesInMonth({ dates }: { dates: AcademicDate[] }) {
  const { academicDates } = useCalendar();
  const names = dates
    .filter((date) => !goesOn(date, academicDates))
    .map(({ name }) => name)
    .join(", ");
  return (
    <p title={names} className="academic-date h-[18px]">
      {names ? <span className="truncate">{names}</span> : <i aria-hidden />}
    </p>
  );
}

/** At the top of a day, with what they mean. */
export function DatesOfDay({ day }: { day: string }) {
  const dates = useCalendar().academicDates.filter((date) => date.day === day);
  if (dates.length === 0) return null;
  return (
    <ul aria-label="Academic calendar" className="mb-4 space-y-2.5">
      {dates.map(({ name, note }) => (
        <li key={name}>
          <p className="text-14 font-semibold leading-5">{name}</p>
          {note && <p className="text-muted [text-wrap:pretty]">{note}</p>}
        </li>
      ))}
    </ul>
  );
}
