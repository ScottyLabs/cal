"use client";

import { type ReactNode, useEffect, useMemo, useRef } from "react";
import EventRow from "@components/EventRow";
import Pane, { ListSection } from "@components/Pane";
import { SearchInput } from "@components/ui/Field";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useLens, useSessions } from "~/context/CalendarContext";
import { byDay } from "../../components/calendar/MonthGrid";
import { useRemembered } from "../../hooks/useRemembered";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { addDays, dayKey, fromKey } from "../../utils/days";
import { matches } from "../../utils/event";
import { endOf, hasHours, keyOf, overlapOf, type Session, startOf } from "../../utils/session";

/** How many days load at a time, and how often: about half a year in all. */
const DAYS = 28;
const PARTS = 7;

const dayName = (key: string) => {
  const today = new Date();
  if (key === dayKey(today)) return "Today";
  if (key === dayKey(addDays(today, 1))) return "Tomorrow";
  return formatDay(fromKey(key));
};

/** The events by day. What began on an earlier day and goes on is said once, after today. */
function toSections(sessions: Session[], from: Date, term: string) {
  const now = new Date();
  const today = dayKey(now);
  const isFirst = dayKey(from) === today;
  const coming = sessions.filter(
    (session) =>
      session.kind === "event" &&
      endOf(session) > now &&
      (isFirst || startOf(session) >= from) &&
      matches(session, term),
  );
  const isGoingOn = (session: Session) => !hasHours(session) && startOf(session) < fromKey(today);
  const toRow = (session: Session) => ({
    session,
    label: session.all_day ? "All day" : formatStart(startOf(session)),
    overlap: session.going ? undefined : overlapOf(session, sessions),
  });
  const goingOn = coming.filter(isGoingOn).map((session) => ({ session }));
  const days = [...byDay(coming.filter((session) => !isGoingOn(session)))];
  const toSection = ([key, list]: [string, Session[]]) => ({
    title: dayName(key),
    rows: list.map(toRow),
  });
  return [
    ...days.filter(([key]) => key <= today).map(toSection),
    ...(goingOn.length > 0 ? [{ title: "Going on now", rows: goingOn }] : []),
    ...days.filter(([key]) => key > today).map(toSection),
  ];
}

/** Calls `onNear` once the end of the list is less than a screen away. */
function End({ onNear }: { onNear: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onNear();
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div aria-hidden className="relative">
      <div ref={ref} className="pointer-events-none absolute bottom-0 h-screen w-px" />
    </div>
  );
}

type PartProps = {
  index: number;
  term: string;
  /** An earlier part has events. */
  found?: boolean;
};

/** The events of 28 days, then the next part once it is needed: when the person gets there, or to search it. */
function Part({ index, term, found = false }: PartProps) {
  const [isReached, setIsReached] = useRemembered(`events.reached.${index}`, false);
  const today = new Date();
  const start = dayKey(addDays(today, index * DAYS));
  const end = dayKey(addDays(today, (index + 1) * DAYS));
  const { sessions, loading, failed, retry } = useSessions(start, end);
  const sections = useMemo(
    () => toSections(sessions, fromKey(start), term),
    [sessions, start, term],
  );

  if (failed) return <LoadError onRetry={retry}>Could not load events.</LoadError>;
  if (loading) {
    return (
      <div aria-busy className="space-y-5 pt-5 first:pt-2">
        {[0, 1, 2, 3, 4].map((row) => (
          <Skeleton key={row} className="h-10 w-4/5" />
        ))}
      </div>
    );
  }

  const wanted = term.trim();
  const hasEvents = found || sections.length > 0;
  const until = formatDay(fromKey(end));
  let rest: ReactNode;
  if (index < PARTS - 1) {
    rest =
      isReached || wanted ? (
        <Part index={index + 1} term={term} found={hasEvents} />
      ) : (
        <End onNear={() => setIsReached(true)} />
      );
  } else if (hasEvents) {
    rest = <p className="pt-5 text-[13px] text-muted">Nothing more before {until}.</p>;
  } else {
    rest = (
      <Empty>
        {wanted ? `No events before ${until} match "${wanted}".` : `Nothing before ${until}.`}
      </Empty>
    );
  }

  return (
    <>
      {sections.map(({ title, rows }) => (
        <ListSection key={title} title={title}>
          {rows.map((row) => (
            <EventRow key={keyOf(row.session)} {...row} />
          ))}
        </ListSection>
      ))}
      {rest}
    </>
  );
}

/** Everything happening on campus, day by day from today. */
export default function EventsPage() {
  useLens("events");
  const [term, setTerm] = useRemembered("events.term", "");
  const list = useRef<HTMLDivElement>(null);

  return (
    <Pane
      title="Events"
      header={
        <SearchInput
          label="Search events"
          placeholder="Search events"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            list.current!.scrollIntoView();
          }}
        />
      }
    >
      <div ref={list}>
        <Part index={0} term={term} />
      </div>
    </Pane>
  );
}
