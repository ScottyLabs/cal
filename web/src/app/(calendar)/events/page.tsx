"use client";

import { useMemo } from "react";
import EventRow from "@components/EventRow";
import Pane, { ListSection } from "@components/Pane";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useLens, useSessions } from "~/context/CalendarContext";
import { byDay } from "../../components/calendar/MonthGrid";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { addDays, dayKey, fromKey } from "../../utils/days";
import { endOf, hasHours, keyOf, overlapOf, startOf } from "../../utils/session";

const DAYS = 14;

const dayName = (key: string) => {
  const today = new Date();
  if (key === dayKey(today)) return "Today";
  if (key === dayKey(addDays(today, 1))) return "Tomorrow";
  return formatDay(fromKey(key));
};

export default function EventsPage() {
  useLens("events");
  const today = new Date();
  const { sessions, loading, failed, retry } = useSessions(
    dayKey(today),
    dayKey(addDays(today, DAYS)),
  );
  const days = useMemo(() => {
    const now = new Date();
    return byDay(
      sessions.filter(
        (session) =>
          session.kind === "event" &&
          endOf(session) > now &&
          startOf(session) >= fromKey(dayKey(now)),
      ),
    );
  }, [sessions]);

  return (
    <Pane title="Events">
      {failed && <LoadError onRetry={retry}>Could not load events.</LoadError>}
      {loading && (
        <div aria-busy className="space-y-5 pt-2">
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-10 w-4/5" />
          ))}
        </div>
      )}
      {!loading && !failed && days.size === 0 && <Empty>Nothing in the next two weeks.</Empty>}
      {[...days].map(([key, list]) => (
        <ListSection key={key} title={dayName(key)}>
          {list.map((session) => (
            <EventRow
              key={keyOf(session)}
              session={session}
              label={hasHours(session) ? formatStart(startOf(session)) : "All day"}
              overlap={session.going ? undefined : overlapOf(session, sessions)}
            />
          ))}
        </ListSection>
      ))}
    </Pane>
  );
}
