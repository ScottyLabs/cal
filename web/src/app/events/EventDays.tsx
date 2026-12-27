import { type ReactNode, useMemo } from "react";
import { useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import ListSection from "@components/list/ListSection";
import NearEnd from "@components/list/NearEnd";
import { Empty, LoadError } from "@components/ui/States";
import { useRemembered } from "../hooks/useRemembered";
import { campusNow } from "../utils/clock";
import { addDays, dayKey, fromKey } from "../utils/days";
import { DAYS, type Filter, toDays } from "./days";
import DaySection, { GoingOn, LoadingDays } from "./DaySection";

/** How often more days load: about half a year in all. */
const PARTS = 7;
const NOTHING = new Set<string>();

type Props = {
  term: string;
  filter: Filter;
  index?: number;
  /** What had a poster in the parts before. */
  shown?: Set<string>;
  /** An earlier part has events. */
  found?: boolean;
};

/** The events of 28 days, then the next part once it is needed: when the person gets there, or to search it. */
export default function EventDays({
  term,
  filter,
  index = 0,
  shown = NOTHING,
  found = false,
}: Props) {
  const { followed } = useSchedule();
  const [isReached, setIsReached] = useRemembered(`events.reached.${index}`, false);
  const today = campusNow();
  const start = dayKey(addDays(today, index * DAYS));
  const end = dayKey(addDays(today, (index + 1) * DAYS));
  const { sessions, loading, failed, retry } = useSessions(start, end, { isPublic: true });
  const { days, goingOn, seen } = useMemo(
    () => toDays(sessions, { from: fromKey(start), term, filter, followed, shown }),
    [sessions, start, term, filter, followed, shown],
  );

  if (failed) {
    return (
      <ListSection className="border-t border-line pt-3 first:border-0">
        <LoadError onRetry={retry}>Couldn't load events.</LoadError>
      </ListSection>
    );
  }
  if (loading) return <LoadingDays />;

  const wanted = term.trim();
  const hasEvents = found || days.length + goingOn.length > 0;
  const isToday = days[0]?.key === dayKey(today);
  let rest: ReactNode;
  if (index < PARTS - 1) {
    rest =
      isReached || wanted ? (
        <EventDays index={index + 1} term={term} filter={filter} shown={seen} found={hasEvents} />
      ) : (
        <NearEnd onNear={() => setIsReached(true)} />
      );
  } else {
    const nothing = wanted
      ? `No events in the next 6 months match "${wanted}"`
      : "No events in the next 6 months";
    rest = (
      <ListSection className="border-t border-line pb-10 pt-3 first:border-0">
        <Empty>{hasEvents ? "No more events in the next 6 months" : nothing}</Empty>
      </ListSection>
    );
  }

  return (
    <>
      {isToday && <DaySection day={days[0]!} />}
      {goingOn.length > 0 && <GoingOn events={goingOn} />}
      {days.slice(isToday ? 1 : 0).map((day) => (
        <DaySection key={day.key} day={day} />
      ))}
      {rest}
    </>
  );
}
