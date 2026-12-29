import { type ReactNode, useMemo } from "react";
import { useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import ListSection from "@components/list/ListSection";
import NearEnd from "@components/list/NearEnd";
import Button from "@components/ui/Button";
import { Empty, LoadError } from "@components/ui/States";
import { useRemembered } from "../hooks/useRemembered";
import { campusNow } from "../utils/clock";
import { addDays, dayKey, fromKey } from "../utils/days";
import { DAYS, eventsOf, type Filter, toDays } from "./days";
import DaySection, { GoingOn, LoadingDays } from "./DaySection";

/** How often more days load: about half a year in all. */
const PARTS = 7;
const NOTHING = new Set<string>();

type Props = {
  term: string;
  /** What it has found, or null while that is on its way. */
  matching?: Set<string> | null;
  filter: Filter;
  /** Leaves the filter. */
  onAll: () => void;
  index?: number;
  /** What had a poster in the parts before. */
  shown?: Set<string>;
  /** An earlier part has events. */
  found?: boolean;
  /** The days without classes, and why. */
  daysOff: Map<string, string>;
  /** Hears which day is at the top. */
  onReach?: (day: string) => void;
};

/** The events of 28 days, then the next part once it is needed: when the person gets there, or to search it. */
export default function EventDays({
  term,
  matching,
  filter,
  onAll,
  index = 0,
  shown = NOTHING,
  found = false,
  daysOff,
  onReach,
}: Props) {
  const { followed } = useSchedule();
  const [isReached, setIsReached] = useRemembered(`events.reached.${index}`, false);
  const today = campusNow();
  const start = dayKey(addDays(today, index * DAYS));
  const end = dayKey(addDays(today, (index + 1) * DAYS));
  const { sessions, loading, failed, retry } = useSessions(start, end, { isPublic: true });
  const { days, goingOn, seen } = useMemo(
    () =>
      toDays(sessions, {
        from: fromKey(start),
        matching: matching ?? undefined,
        filter,
        followed,
        shown,
      }),
    [sessions, start, matching, filter, followed, shown],
  );

  if (failed) {
    return (
      <ListSection className="border-t border-line pt-3 first:border-0">
        <LoadError onRetry={retry}>Couldn't load events.</LoadError>
      </ListSection>
    );
  }
  if (loading || matching === null) return <LoadingDays />;

  const wanted = term.trim();
  const hasEvents = found || days.length + goingOn.length > 0;
  const isToday = days[0]?.key === dayKey(today);
  let rest: ReactNode;
  if (index < PARTS - 1) {
    rest =
      isReached || wanted ? (
        <EventDays
          index={index + 1}
          term={term}
          matching={matching}
          filter={filter}
          onAll={onAll}
          shown={seen}
          found={hasEvents}
          daysOff={daysOff}
          onReach={onReach}
        />
      ) : (
        <NearEnd onNear={() => setIsReached(true)} />
      );
  } else {
    const events = `${eventsOf(filter)} in the next 6 months`;
    const all = !hasEvents && (filter.whose || filter.what) && (
      <Button size="sm" onClick={onAll}>
        {wanted ? "Search all events" : "Show all events"}
      </Button>
    );
    rest = (
      <ListSection className="border-t border-line pb-10 pt-3 first:border-0">
        <Empty action={all}>
          {hasEvents ? `No more ${events}` : `No ${events}${wanted ? ` match "${wanted}"` : ""}`}
        </Empty>
      </ListSection>
    );
  }

  return (
    <>
      {index === 0 && sessions.some((session) => session.is_far) && (
        <p className="px-[22px] py-3.5 text-muted max-md:px-[18px]">
          These events are in Pittsburgh.
        </p>
      )}
      {isToday && <DaySection day={days[0]!} off={daysOff.get(days[0]!.key)} onReach={onReach} />}
      {goingOn.length > 0 && <GoingOn events={goingOn} />}
      {days.slice(isToday ? 1 : 0).map((day) => (
        <DaySection key={day.key} day={day} off={daysOff.get(day.key)} onReach={onReach} />
      ))}
      {rest}
    </>
  );
}
