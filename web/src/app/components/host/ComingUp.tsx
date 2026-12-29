import { type ReactNode, useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { useAuth } from "~/context/AuthContext";
import { useSessions } from "~/context/CalendarContext";
import { formatBlockHours } from "../../utils/calendarUtils";
import { attendanceOf } from "../../utils/dates";
import { addDays, dayKey } from "../../utils/days";
import { rhythmOf, startsAt } from "../../utils/meetings";
import { endOf, hasHours, hostNames, overlapOf, startOf } from "../../utils/session";
import type { Attendance, OrgSummary, Series } from "../../utils/types";
import { whereShort } from "../../utils/places";
import CampusTime from "../ui/CampusTime";
import { LoadError, Skeleton } from "../ui/States";
import Line from "../ui/Line";
import More from "../ui/More";
import Row from "../ui/Row";
import Part from "../ui/Part";
import { inSpans, nextDay, sessionOf, SPAN } from "./upcoming";
import { DateMark } from "../calendar/DayNumber";
import { crowdOf } from "../event/signUp";
import SessionRow from "../calendar/SessionRow";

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
  return upcoming.map((series, i) => {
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
      <SessionRow
        key={key}
        sessions={[session]}
        when={
          startOf(session) < nextDay(series) ? (
            "Now"
          ) : (
            <DateMark
              date={startOf(session)}
              above={upcoming[i - 1] && startsAt(upcoming[i - 1]!)}
            />
          )
        }
        overlap={overlapOf(session, sessions)}
        // The calendar leaves out tutoring for a course the person does not follow.
        canGo={!isSignedIn || sessions.includes(session)}
      >
        <span className="block">{[hours, rhythmOf(series)].filter(Boolean).join(", ")}</span>
        <Line end={crowdOf(session, series.crowd)}>
          {[whereShort(session), series.host && hostNames(session)].filter(Boolean).join(", ")}
        </Line>
      </SessionRow>
    );
  });
}

type Props = {
  org: OrgSummary;
  upcoming: Series[];
  title?: string;
  /** What comes after it, which waits until its rows are as high as they will be. */
  children?: ReactNode;
};

/** What a course or club holds next, in a panel. */
export default function ComingUp({ org, upcoming, title = "Upcoming events", children }: Props) {
  const [isAll, setIsAll] = useState(false);
  const spans = inSpans(upcoming.slice(0, SHOWN), SPAN);
  const start = spans[0] && nextDay(spans[0][0]!);
  // Its first rows ask for the same dates.
  const { loading } = useSessions(
    start ? dayKey(start) : "",
    start ? dayKey(addDays(start, SPAN)) : "",
  );
  if (!start) return children;
  return (
    <>
      <Part title={title} note={<CampusTime />}>
        <ul className="space-y-[3px]">
          {inSpans(upcoming.slice(0, isAll ? undefined : SHOWN), SPAN).map((span) => (
            <Span key={span[0]!.event_id} org={org} upcoming={span} />
          ))}
        </ul>
        {!isAll && <More count={upcoming.length - SHOWN} onClick={() => setIsAll(true)} />}
      </Part>
      {!loading && children}
    </>
  );
}

/** In their place, for a club that has nothing planned. */
export function NoEvents({ org }: { org: OrgSummary }) {
  const { followed } = useSchedule();
  return (
    <p className="text-14 leading-5 text-muted">
      No upcoming events.
      {!followed.has(org.org_id) &&
        org.type !== "PERSON" &&
        " Follow to see new events on your calendar."}
    </p>
  );
}

/** At the end of a row, for its own people: "34 came". */
export function Came(count: Attendance) {
  const text = attendanceOf(count);
  return text && <span className="pr-2.5 text-muted">{text}</span>;
}

/** What a quiet club did, which says what to expect of it. */
export function Lately({ past }: { past: Series[] }) {
  const [isAll, setIsAll] = useState(false);
  if (past.length === 0) return null;
  return (
    <Part title="Past events">
      <ul className="space-y-[3px]">
        {past.slice(0, isAll ? undefined : LATELY).map((series) => (
          <Row
            key={series.event_id}
            when={<DateMark date={startsAt(series)} />}
            title={series.title}
            end={<Came {...series} />}
            to={{ kind: "event", id: series.event_id, day: series.day, key: series.key }}
          />
        ))}
      </ul>
      {!isAll && <More count={past.length - LATELY} onClick={() => setIsAll(true)} />}
    </Part>
  );
}
