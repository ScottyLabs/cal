import EventRow from "@components/EventRow";
import { isPlace } from "@components/LocationLink";
import { ListSection } from "@components/Pane";
import { weekday } from "@components/calendar/DayNumber";
import { LoadError, Skeleton } from "@components/ui/States";
import { useSessions } from "~/context/CalendarContext";
import { formatBlockHours } from "../../../utils/calendarUtils";
import { formatTimeRange } from "../../../utils/dateService";
import { addDays, dayKey, fromKey } from "../../../utils/days";
import { startsAt } from "../../../utils/meetings";
import { endOf, hasHours, overlapOf, type Session, startOf } from "../../../utils/session";
import type { OrgSummary, Series } from "../../../utils/types";
import SeriesRow from "./SeriesRow";

// The most that useSessions loads at once.
const SPAN = 42;

const today = () => fromKey(dayKey(new Date()));

/** The day of its next date, or today when it is on now. */
export const nextDay = (series: Series) =>
  new Date(Math.max(startsAt(series).getTime(), today().getTime()));

/** In groups whose next dates are at most a span apart. `upcoming` is in order of start. */
function inSpans(upcoming: Series[]) {
  const spans: Series[][] = [];
  for (const series of upcoming) {
    const last = spans.at(-1);
    if (last && nextDay(series) < addDays(nextDay(last[0]!), SPAN)) last.push(series);
    else spans.push([series]);
  }
  return spans;
}

const monthDay = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** "Sat, 5:30 - 10:30 PM", or all its days. */
function hoursOf(session: Session) {
  const [start, end] = [startOf(session), endOf(session)];
  return hasHours(session)
    ? `${weekday(start)}, ${formatBlockHours(start, end)}`
    : formatTimeRange(session.start, session.end, session.timezone, true);
}

/** What happens again and again, then the single dates. */
function Span({ upcoming }: { upcoming: Series[] }) {
  const start = nextDay(upcoming[0]!);
  const { sessions, loading, failed, retry } = useSessions(
    dayKey(start),
    dayKey(addDays(start, SPAN)),
  );
  if (failed) {
    return (
      <li>
        <LoadError onRetry={retry}>Could not load these dates.</LoadError>
      </li>
    );
  }
  if (loading) {
    return (
      <li aria-busy className="py-2">
        <Skeleton className="h-14 w-4/5" />
      </li>
    );
  }
  const inOrder = [...upcoming].sort((a, b) => Number(!a.more_dates) - Number(!b.more_dates));
  return inOrder.map((series) => {
    const session = sessions.find(
      ({ event_id, start }) =>
        event_id === series.event_id && Date.parse(start) === Date.parse(series.start_datetime),
    );
    const overlap = session && !session.going ? overlapOf(session, sessions) : undefined;
    const key = `${series.event_id}/${series.start_datetime}`;
    if (!session || series.more_dates > 0) {
      return <SeriesRow key={key} series={series} session={session} overlap={overlap} />;
    }
    const starts = startsAt(series);
    return (
      <EventRow
        key={key}
        session={session}
        label={starts < today() ? "Now" : monthDay(starts)}
        overlap={overlap}
      >
        {[hoursOf(session), session.location].filter((part) => part && isPlace(part)).join(", ")}
      </EventRow>
    );
  });
}

const LATELY = 5;

/** What a host holds next, or what it held lately when nothing is planned. */
export default function ComingUp({ org }: { org: OrgSummary }) {
  return (
    <>
      <ListSection title="Coming up">
        {inSpans(org.upcoming).map((upcoming) => (
          <Span key={upcoming[0]!.event_id} upcoming={upcoming} />
        ))}
        {org.upcoming.length === 0 && <li className="text-[13px] text-muted">Nothing scheduled</li>}
      </ListSection>
      {org.past.length > 0 && (
        <ListSection title="Lately">
          {org.past.slice(0, LATELY).map((series) => (
            <li key={series.event_id} className="flex items-start gap-3 py-1 text-sm leading-5">
              <span className="w-[70px] flex-shrink-0 text-[13px] text-muted">
                {monthDay(startsAt(series))}
              </span>
              <span className="min-w-0 break-words">{series.title}</span>
            </li>
          ))}
        </ListSection>
      )}
    </>
  );
}
