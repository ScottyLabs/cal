import { type ReactNode, useState } from "react";
import { useWeeks } from "~/context/CalendarContext";
import { useAuth } from "~/context/AuthContext";
import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import { campusNow, onCampus } from "../../utils/clock";
import { addDays, dayKey, startOfWeek } from "../../utils/days";
import {
  endOf,
  overAt,
  hasHours,
  keyOf,
  onSameDay,
  overlapOf,
  sameThing,
  type Session,
  startOf,
} from "../../utils/session";
import type { DateLink, EventPage, OrgSummary, Series } from "../../utils/types";
import { DateMark } from "../calendar/DayNumber";
import SessionRow from "../calendar/SessionRow";
import { Came } from "../host/ComingUp";
import { quietLink } from "../ui/links";
import Part from "../ui/Part";
import Row, { Rows } from "../ui/Row";
import OpenLink from "../OpenLink";
import { buttonClass } from "../ui/Button";
import More from "../ui/More";

const SHOWN = 6;
// Later than that is on the page of the host.
const DAYS = 42;

const hours = (session: Session) =>
  hasHours(session) ? formatBlockHours(startOf(session), endOf(session)) : "All day";

/** When else there is help with that course this week. */
export function OtherTimes({ session, sessions }: { session: Session; sessions: Session[] }) {
  const times = sessions
    .filter(
      (other) =>
        keyOf(other) !== keyOf(session) && sameThing(session, other) && overAt(other) > campusNow(),
    )
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  if (times.length === 0) return null;
  return (
    <Part title="Other times">
      <ul className="space-y-[3px]">
        {times.slice(0, SHOWN).map((other, i) => (
          <SessionRow
            key={keyOf(other)}
            sessions={[other]}
            when={<DateMark date={startOf(other)} above={times[i - 1] && startOf(times[i - 1]!)} />}
            title={hours(other)}
          >
            {other.title === session.title ? "" : other.title}
          </SessionRow>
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

type AlsoProps = {
  /** The title of the one that is shown. */
  title: string;
  host: OrgSummary;
  /** What comes after it, which waits for it. */
  children?: ReactNode;
};

/** What else its host has planned. */
export function AlsoFrom({ title: shown, host, children }: AlsoProps) {
  const { isSignedIn } = useAuth();
  const today = campusNow();
  const until = addDays(today, DAYS);
  const planned = host.upcoming
    .filter(({ title }) => title !== shown)
    .map((series) => sessionOf(series, host))
    .filter((other) => startOf(other) < until)
    .slice(0, SHOWN);
  const weeks = planned.map((other) => dayKey(startOfWeek(startOf(other))));
  const { sessions, loading } = useWeeks([...new Set(weeks)]);
  if (isSignedIn && loading && planned.length > 0) return null;

  return (
    <>
      {planned.length > 0 && (
        <Part title={`More from ${host.name}`}>
          <ul className="space-y-[3px]">
            {planned.map((series, i) => {
              const other =
                sessions.find((s) => s.event_id === series.event_id && s.day === series.day) ??
                series;
              return (
                <SessionRow
                  key={keyOf(other)}
                  sessions={[other]}
                  when={
                    <DateMark
                      date={startOf(other)}
                      above={planned[i - 1] && startOf(planned[i - 1]!)}
                    />
                  }
                  overlap={overlapOf(other, sessions)}
                >
                  {hours(other)}
                  {other.repeats === "weekly" && ", every week"}
                </SessionRow>
              );
            })}
          </ul>
        </Part>
      )}
      {children}
    </>
  );
}

/** Each opens the event on that date. */
export const DateChips = ({ dates }: { dates: DateLink[] }) => (
  <ul className="flex flex-wrap gap-2">
    {dates.map(({ event_id: id, key, day, start }) => (
      <li key={start}>
        <OpenLink
          to={{ kind: "event", id, day, key }}
          className={buttonClass({ variant: "chip", size: "sm" })}
        >
          {formatDay(onCampus(start))}
        </OpenLink>
      </li>
    ))}
  </ul>
);

const FIRST = 4;

/** For the people who hold it: when it was, and how many came. */
function EarlierDates({ dates }: { dates: EventPage["past_dates"] }) {
  const [isOpen, setIsOpen] = useState(false);
  if (dates.length === 0) return null;
  return (
    <>
      <div className="mt-2.5 first:mt-0">
        <button
          type="button"
          aria-expanded={isOpen}
          className={quietLink}
          onClick={() => setIsOpen(!isOpen)}
        >
          Earlier dates
        </button>
      </div>
      {isOpen && (
        <div className="mt-2.5">
          <Rows>
            {dates.map(({ event_id: id, key, day, start, ...count }) => (
              <Row
                key={start}
                isFlush
                title={formatDay(onCampus(start))}
                to={{ kind: "event", id, day, key }}
                end={<Came {...count} />}
              />
            ))}
          </Rows>
        </div>
      )}
    </>
  );
}

/** When it is again. */
export function MoreDates({ page }: { page: EventPage }) {
  const [all, setAll] = useState(false);
  const dates = page.next_dates.filter(({ start }) => start !== page.date.start);
  const past = (page.past_dates ?? []).filter(({ start }) => start !== page.date.start);
  if (dates.length + past.length === 0) return null;
  // Those after the one that is open, and near the end the last ones.
  const next = dates.findIndex(({ start }) => start > page.date.start);
  const from = Math.max(0, Math.min(next < 0 ? Infinity : next, dates.length - FIRST));
  const shown = all ? dates : dates.slice(from, from + FIRST);
  return (
    <Part title="More dates">
      {shown.length > 0 && <DateChips dates={shown} />}
      <More count={dates.length - shown.length} onClick={() => setAll(true)} />
      <EarlierDates dates={past} />
    </Part>
  );
}
