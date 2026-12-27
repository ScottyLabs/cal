import { useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { useAuth } from "~/context/AuthContext";
import { useSessions } from "~/context/CalendarContext";
import { formatBlockHours } from "../../utils/calendarUtils";
import { addDays, dayKey } from "../../utils/days";
import { rhythmOf, startsAt } from "../../utils/meetings";
import { endOf, hasHours, overlapOf, startOf } from "../../utils/session";
import type { OrgSummary, Series } from "../../utils/types";
import { whereText } from "../../utils/places";
import CampusTime from "../ui/CampusTime";
import { LoadError, Skeleton } from "../ui/States";
import More from "./More";
import OpenLink from "../OpenLink";
import Part from "./Part";
import { inSpans, nextDay, sessionOf } from "./upcoming";
import DateRow from "./DateRow";
import { dayLabel } from "./dayLabel";

// The most that useSessions loads at once.
const SPAN = 42;
const SHOWN = 6;
const LATELY = 5;

/** What comes up in the same weeks, with whether the person goes. */
function Span({ org, upcoming }: { org: OrgSummary; upcoming: Series[] }) {
  const { isSignedIn } = useAuth();
  const start = nextDay(upcoming[0]!);
  const { sessions, loading, failed, retry } = useSessions(
    dayKey(start),
    dayKey(addDays(start, SPAN)),
  );
  if (failed) {
    return (
      <li>
        <LoadError onRetry={retry}>Couldn't load dates.</LoadError>
      </li>
    );
  }
  return upcoming.map((series) => {
    const key = `${series.event_id}/${series.start_datetime}`;
    if (loading) {
      return (
        <li key={key} aria-busy className="py-2">
          <Skeleton className="h-[33px]" />
        </li>
      );
    }
    const session = sessionOf(series, org, sessions);
    const hours = hasHours(session)
      ? formatBlockHours(startOf(session), endOf(session))
      : "All day";
    return (
      <DateRow
        key={key}
        session={session}
        label={startOf(session) < nextDay(series) ? "Now" : dayLabel(startOf(session))}
        overlap={session.going ? undefined : overlapOf(session, sessions)}
        // The calendar leaves out tutoring for a course the person does not follow.
        canGo={!isSignedIn || sessions.includes(session)}
      >
        <span className="block">{[hours, rhythmOf(series)].filter(Boolean).join(", ")}</span>
        {whereText(session)}
      </DateRow>
    );
  });
}

/** What a club holds next, or what it held lately when nothing is planned. */
export default function ComingUp({ org }: { org: OrgSummary }) {
  const [isAll, setIsAll] = useState(false);
  const { followed } = useSchedule();
  const shown = org.upcoming.slice(0, isAll ? undefined : SHOWN);
  return (
    <>
      <Part title="Upcoming events" note={shown.length > 0 && <CampusTime />}>
        {shown.length === 0 && (
          <p className="text-14 leading-5 text-muted">
            No upcoming events.
            {!followed.has(org.org_id) &&
              org.type !== "PERSON" &&
              " Follow to see new events on your calendar."}
          </p>
        )}
        <ul className="space-y-[3px]">
          {inSpans(shown, SPAN).map((upcoming) => (
            <Span key={upcoming[0]!.event_id} org={org} upcoming={upcoming} />
          ))}
        </ul>
        {!isAll && <More count={org.upcoming.length - SHOWN} onClick={() => setIsAll(true)} />}
      </Part>
      <Lately past={org.past} />
    </>
  );
}

/** What a quiet club did, which says what to expect of it. */
export function Lately({ past }: { past: Series[] }) {
  const [isAll, setIsAll] = useState(false);
  if (past.length === 0) return null;
  return (
    <Part title="Past events">
      <ul className="space-y-1">
        {past.slice(0, isAll ? undefined : LATELY).map((series) => (
          <li key={series.event_id} className="flex gap-2.5">
            <span className="w-[46px] flex-shrink-0 text-12 leading-[18px] text-faint narrow">
              {startsAt(series).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            </span>
            <OpenLink
              to={{ kind: "event", id: series.event_id, day: series.day, key: series.key }}
              className="tap min-w-0 break-words underline-offset-[3px] hover:underline"
            >
              {series.title}
            </OpenLink>
          </li>
        ))}
      </ul>
      {!isAll && <More count={past.length - LATELY} onClick={() => setIsAll(true)} />}
    </Part>
  );
}
