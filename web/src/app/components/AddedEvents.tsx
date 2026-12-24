"use client";

import Link from "next/link";
import { FiX } from "react-icons/fi";
import { type SavedOccurrence, useEventState } from "~/context/EventStateContext";
import { useToast } from "~/context/ToastContext";
import type { EventType } from "../types/EventType";
import { formatTimeRange } from "../utils/dateService";
import { groupBy } from "../utils/helpers";
import LocationLink from "./LocationLink";
import Button from "./ui/Button";
import { Empty, LoadError, Skeleton } from "./ui/States";

/** The next time of each event that is not over. */
function upcoming(occurrences: SavedOccurrence[]) {
  const ahead = occurrences
    .filter((occurrence) => new Date(occurrence.end_datetime) > new Date())
    .sort((a, b) => Date.parse(a.start_datetime) - Date.parse(b.start_datetime));
  return groupBy(ahead, (occurrence) => `${occurrence.event_id}`).map(([next]) => next!);
}

function AddedEvent({ occurrence }: { occurrence: SavedOccurrence }) {
  const { openDetails, setAdded } = useEventState();
  const toast = useToast();
  const event = { ...occurrence, id: occurrence.event_id } as unknown as EventType;

  const remove = () => {
    void setAdded(event, false);
    toast({
      message: `Removed ${event.title}`,
      action: { label: "Undo", onClick: () => void setAdded(event, true) },
    });
  };

  return (
    <li className="flex items-start gap-1 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <button
          type="button"
          className="line-clamp-2 text-left font-medium hover:underline"
          onClick={(e) => {
            const anchorRect = e.currentTarget.getBoundingClientRect();
            openDetails(event.id, event, { x: 0, y: 0, anchorRect });
          }}
        >
          {event.title}
        </button>
        <div className="break-words text-[13px] leading-5 text-muted">
          <p>
            <Link href={`/orgs/${occurrence.org_id}`} className="hover:underline">
              {occurrence.org}
            </Link>
          </p>
          <p>
            {formatTimeRange(
              event.start_datetime,
              event.end_datetime,
              event.event_timezone,
              event.is_all_day,
            )}
          </p>
          {event.location && (
            <p>
              <LocationLink location={event.location} />
            </p>
          )}
        </div>
      </div>
      <Button
        variant="quiet"
        size="icon"
        className="-mr-2 -mt-1.5 max-md:-mr-3.5 max-md:-mt-3 max-md:h-11 max-md:w-11"
        aria-label={`Remove ${event.title}`}
        onClick={remove}
      >
        <FiX size={16} />
      </Button>
    </li>
  );
}

/** The events the student added on their own. */
export default function AddedEvents() {
  const { savedEventIds, savedOccurrences, savedStatus, loadSaved } = useEventState();

  if (savedStatus === "loading") return <Skeleton className="my-3 h-4 w-3/5" />;
  if (savedStatus === "failed") {
    return <LoadError onRetry={() => void loadSaved()}>Your events did not load.</LoadError>;
  }

  const events = upcoming(savedOccurrences.filter(({ event_id }) => savedEventIds.has(event_id)));
  if (events.length === 0) {
    return (
      <Empty>
        Events you add in{" "}
        <Link href="/explore" className="text-accent-text hover:underline">
          Explore
        </Link>{" "}
        show up here.
      </Empty>
    );
  }
  return (
    <ul>
      {events.map((occurrence) => (
        <AddedEvent key={occurrence.id} occurrence={occurrence} />
      ))}
    </ul>
  );
}
