import type { CampusEvent, CampusWeek as Week } from "../utils/api/events";
import { formatHours, formatTimeRange } from "../utils/dateService";
import { dayKey, daysFrom, fromKey } from "../utils/days";
import DayNumber, { weekday } from "./calendar/DayNumber";
import { isPlace } from "./LocationLink";
import { Skeleton } from "./ui/States";

const DAY = 24 * 3600_000;

const campusDay = (event: CampusEvent) =>
  new Date(event.start_datetime).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

function timeOf({ start_datetime: start, end_datetime: end, ...event }: CampusEvent) {
  if (Date.parse(end) - Date.parse(start) > DAY) {
    return formatTimeRange(start, end, event.event_timezone, true);
  }
  return event.is_all_day ? "All day" : formatHours(start, end, event.event_timezone);
}

/** Looks like what is open to you on the calendar. */
function EventBlock({ event }: { event: CampusEvent }) {
  return (
    <li className="break-words rounded-md border border-muted/60 px-2.5 py-2 text-[13px] leading-snug">
      <p className="line-clamp-3 font-medium">{event.title}</p>
      <p className="mt-0.5 text-muted">{event.org}</p>
      <p className="mt-0.5 text-muted">{timeOf(event)}</p>
      {event.location && isPlace(event.location) && (
        <p className="mt-0.5 line-clamp-2 text-muted">{event.location}</p>
      )}
    </li>
  );
}

const period = (days: Date[]) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })
    .formatRange(days[0]!, days.at(-1)!)
    .replace(/\s*\u2013\s*/gu, " - ");

/** Seven days of what clubs are doing: columns like the calendar's, or a list on phones. Empty blocks while `week` loads. */
export default function CampusWeek({ week }: { week?: Week }) {
  const days = daysFrom(week ? fromKey(week.start) : new Date(), 7);

  return (
    <section
      aria-label="On campus"
      aria-busy={!week}
      className="border-t border-line px-4 pb-6 md:min-w-0 md:flex-1 md:overflow-y-auto md:border-l md:border-t-0 md:px-6"
    >
      <h2 className="flex h-14 items-center gap-3 text-lg font-medium md:h-[72px]">
        On campus
        {week && <span className="text-sm font-normal text-muted">{period(days)}</span>}
      </h2>
      <div className="gap-2 max-md:space-y-6 md:grid md:grid-cols-7">
        {days.map((day, i) => {
          const events = week?.events.filter((event) => campusDay(event) === dayKey(day));
          return (
            <div key={i} className={events?.length === 0 ? "max-md:hidden" : "min-w-0"}>
              <h3 className="mb-2 flex items-center gap-1 border-line text-xs text-muted md:mb-3 md:h-[68px] md:flex-col md:gap-0.5 md:border-b">
                {week ? (
                  <>
                    {weekday(day)}
                    <DayNumber
                      date={day}
                      className="h-6 min-w-6 text-[13px] md:h-9 md:min-w-9 md:text-[22px]"
                    />
                  </>
                ) : (
                  <Skeleton className="h-4 w-8" />
                )}
              </h3>
              <ul className="space-y-2">
                {events?.map((event) => (
                  <EventBlock
                    key={`${event.org} ${event.title} ${event.start_datetime}`}
                    event={event}
                  />
                )) ?? (
                  <li>
                    <Skeleton className="h-20" />
                  </li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
      {week && <p className="mt-8 text-[13px] text-muted">From TartanConnect and CMU calendars</p>}
    </section>
  );
}
