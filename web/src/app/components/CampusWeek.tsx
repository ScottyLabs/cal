import dayjs from "dayjs";
import Link from "next/link";
import type { CampusEvent, CampusWeek as Week } from "../utils/api/events";
import { formatHours } from "../utils/dateService";
import { assignOrgColors } from "../utils/orgColors";
import { isPlace } from "./LocationLink";
import { Skeleton } from "./ui/States";

const CAMPUS_TIMEZONE = "America/New_York";

function EventBlock({ event, color }: { event: CampusEvent; color: string }) {
  return (
    <li>
      <Link
        href={`/orgs/${event.org_id}`}
        prefetch={false}
        style={{ borderColor: color, backgroundColor: `${color}1f` }}
        className="block break-words rounded-md border-l-[3px] px-2.5 py-2 text-[13px] leading-snug transition-opacity hover:opacity-80"
      >
        <p className="line-clamp-3 font-medium">{event.title}</p>
        <p className="mt-0.5">{event.org}</p>
        {!event.is_all_day && (
          <p className="mt-0.5">
            {formatHours(event.start_datetime, event.end_datetime, event.event_timezone)}
          </p>
        )}
        {event.location && isPlace(event.location) && (
          <p className="mt-0.5 line-clamp-2">{event.location}</p>
        )}
      </Link>
    </li>
  );
}

/** Seven days of what clubs are doing: columns like the calendar's, or a list on phones. Empty blocks while `week` loads. */
export default function CampusWeek({ week }: { week?: Week }) {
  const days = Array.from({ length: 7 }, (_, i) => dayjs(week?.start).add(i, "day"));
  const colors = assignOrgColors([...new Set(week?.events.map((event) => event.org_id))]);

  return (
    <section
      aria-label="On campus"
      aria-busy={!week}
      className="border-t border-line px-4 py-6 md:min-w-0 md:flex-1 md:overflow-y-auto md:border-l md:border-t-0 md:px-6"
    >
      <h2 className="flex items-baseline gap-3 text-xl font-medium">
        On campus
        {week && (
          <span className="text-sm font-normal text-muted">
            {days[0]!.format("MMMM D")} -{" "}
            {days[6]!.format(days[6]!.isSame(days[0], "month") ? "D" : "MMMM D")}
          </span>
        )}
      </h2>
      <div className="mt-5 gap-2 max-md:space-y-6 md:grid md:grid-cols-7">
        {days.map((day, i) => {
          // As text, because the days of two time zones do not compare.
          const date = day.format("YYYY-MM-DD");
          const events = week?.events.filter(
            (event) =>
              dayjs(event.start_datetime).tz(CAMPUS_TIMEZONE).format("YYYY-MM-DD") === date,
          );
          return (
            <div key={i} className={events?.length === 0 ? "max-md:hidden" : "min-w-0"}>
              <h3 className="mb-2 flex items-baseline gap-2 border-line text-[13px] text-muted md:mb-3 md:flex-col md:items-center md:gap-0 md:border-b md:pb-2">
                {week ? day.format("ddd") : <Skeleton className="h-4 w-8" />}
                <span className="text-ink md:text-xl">
                  {week ? (
                    <>
                      <span className="md:hidden">{day.format("MMM")} </span>
                      {day.format("D")}
                    </>
                  ) : (
                    <Skeleton className="mt-1 hidden h-6 w-6 md:block" />
                  )}
                </span>
              </h3>
              <ul className="space-y-2">
                {events?.map((event) => (
                  <EventBlock
                    key={`${event.org_id} ${event.title} ${event.start_datetime}`}
                    event={event}
                    color={colors.get(event.org_id)!}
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
