import { useState } from "react";
import { useSessions } from "~/context/CalendarContext";
import { useAuth } from "~/context/AuthContext";
import { formatBlockHours, formatDay, formatMonthDay } from "../../utils/calendarUtils";
import { campusNow, onCampus } from "../../utils/clock";
import { addDays, dayKey } from "../../utils/days";
import {
  endOf,
  hasHours,
  keyOf,
  onSameDay,
  overlapOf,
  sameThing,
  type Session,
  startOf,
} from "../../utils/session";
import type { EventPage, OrgSummary, Series } from "../../utils/types";
import { weekday } from "../calendar/DayNumber";
import Part from "../host/Part";
import DateRow from "../host/DateRow";
import OpenLink from "../OpenLink";
import Button from "../ui/Button";

const ROWS = "flex flex-col gap-[3px]";
const SHOWN = 6;
// The most that the calendar loads at once.
const DAYS = 42;

const hours = (session: Session) =>
  hasHours(session) ? formatBlockHours(startOf(session), endOf(session)) : "All day";

/** When else there is help with that course this week. */
export function OtherTimes({ session, sessions }: { session: Session; sessions: Session[] }) {
  const times = sessions
    .filter(
      (other) =>
        keyOf(other) !== keyOf(session) && sameThing(session, other) && endOf(other) > campusNow(),
    )
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (times.length === 0) return null;
  return (
    <Part title="Other times">
      <ul className={ROWS}>
        {times.slice(0, SHOWN).map((other) => (
          <DateRow
            key={keyOf(other)}
            session={other}
            label={weekday(startOf(other))}
            title={hours(other)}
          >
            {other.title === session.title ? "" : other.title}
          </DateRow>
        ))}
      </ul>
    </Part>
  );
}

/** Before the calendar knows it, or for someone who has none. */
const sessionOf = (series: Series, host: OrgSummary): Session =>
  onSameDay({
    event_id: series.event_id,
    key: series.key,
    day: series.day,
    title: series.title,
    start: series.start_datetime,
    end: series.end_datetime,
    all_day: series.is_all_day,
    timezone: series.event_timezone,
    location: series.location,
    host_id: host.org_id,
    host: host.name,
    logo: host.logo,
    kind: "event",
    repeats: series.repeats,
    going: false,
    every: false,
  });

/** What else its host has planned. */
export function AlsoFrom({ session, host }: { session: Session; host: OrgSummary }) {
  const { isSignedIn } = useAuth();
  const today = campusNow();
  const until = addDays(today, DAYS);
  const { sessions, loading } = useSessions(dayKey(today), dayKey(until));
  const planned = host.upcoming
    .filter(({ title }) => title !== session.title)
    .map((series) => sessionOf(series, host))
    .filter((other) => startOf(other) < until)
    .slice(0, SHOWN);
  if (planned.length === 0 || (isSignedIn && loading)) return null;

  const isThisWeek = (date: Date) => date < addDays(today, 7);
  return (
    <Part title={`More from ${host.name}`}>
      <ul className={ROWS}>
        {planned.map((series) => {
          const other =
            sessions.find((s) => s.event_id === series.event_id && s.day === series.day) ?? series;
          const start = startOf(other);
          return (
            <DateRow
              key={keyOf(other)}
              session={other}
              label={isThisWeek(start) ? weekday(start) : formatMonthDay(start)}
              overlap={other.going ? undefined : overlapOf(other, sessions)}
            >
              {hours(other)}
              {other.repeats === "weekly" && ", every week"}
            </DateRow>
          );
        })}
      </ul>
    </Part>
  );
}

const FIRST = 4;

/** When it is again. */
export function MoreDates({ page }: { page: EventPage }) {
  const [all, setAll] = useState(false);
  const dates = page.next_dates.filter(({ start }) => start !== page.date.start);
  if (dates.length === 0) return null;
  const shown = dates.slice(0, all ? undefined : FIRST);
  return (
    <Part title="More dates">
      <ul className="flex flex-wrap gap-2">
        {shown.map(({ event_id: id, key, day, start }) => (
          <li key={start}>
            <OpenLink
              to={{ kind: "event", id, day, key }}
              className="flex h-[29px] items-center rounded-control bg-fill px-2.5 hover:bg-fill-strong max-md:h-10 max-md:px-3"
            >
              {formatDay(onCampus(start))}
            </OpenLink>
          </li>
        ))}
        {dates.length > shown.length && (
          <li>
            <Button variant="quiet" className="!h-[29px] max-md:!h-10" onClick={() => setAll(true)}>
              {dates.length - shown.length} more
            </Button>
          </li>
        )}
      </ul>
    </Part>
  );
}
