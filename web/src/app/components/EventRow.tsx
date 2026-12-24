"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useEventState } from "~/context/EventStateContext";
import type { EventType } from "../types/EventType";
import { formatTimeRange } from "../utils/dateService";
import { displayTitle, hasPage, hostPath } from "../utils/event";
import LocationLink from "./LocationLink";
import Button from "./ui/Button";

const LINK = "underline decoration-line underline-offset-2 hover:decoration-current";

type EventRowProps = {
  event: EventType;
  /** In place of the date and time, such as only the hours under a day heading. */
  when?: ReactNode;
  /** One more muted line, such as what it overlaps. */
  note?: ReactNode;
  /** Off on the host's own page. */
  showHost?: boolean;
  /** Off where the event is on the calendar without being added. */
  canAdd?: boolean;
  /** The event while it is pointed at or focused, then null. */
  onPreview?: (event: EventType | null) => void;
  /** After its details open. */
  onOpen?: (event: EventType) => void;
};

/** An event in a list. Goes in a `<ul className="divide-y divide-line">`. */
export default function EventRow({
  event,
  when,
  note,
  showHost = true,
  canAdd = true,
  onPreview,
  onOpen,
}: EventRowProps) {
  const { openDetails, toggleAdded, savedEventIds } = useEventState();
  const added = savedEventIds.has(event.id);

  return (
    <li
      className="flex items-start gap-3 py-3"
      onMouseEnter={() => onPreview?.(event)}
      onMouseLeave={() => onPreview?.(null)}
      onFocus={() => onPreview?.(event)}
      onBlur={() => onPreview?.(null)}
    >
      <div className="min-w-0 flex-1 break-words text-[13px] leading-5 text-muted">
        <button
          type="button"
          onClick={(e) => {
            const anchorRect = e.currentTarget.getBoundingClientRect();
            openDetails(event.id, event, { x: anchorRect.right, y: anchorRect.top, anchorRect });
            onOpen?.(event);
          }}
          className="mb-0.5 block text-left text-base font-medium leading-snug text-ink underline-offset-2 hover:underline"
        >
          {displayTitle(event.title, event.org)}
        </button>
        {showHost && event.org && (
          <p>
            <Link href={hostPath(event)} className={LINK}>
              {event.org}
            </Link>
          </p>
        )}
        <div>
          {when ??
            formatTimeRange(
              event.start_datetime,
              event.end_datetime,
              event.event_timezone,
              event.is_all_day,
            )}
        </div>
        {event.location && (
          <p>
            {event.location === "See TartanConnect" && hasPage(event) ? (
              <a href={event.source_url} target="_blank" rel="noopener noreferrer" className={LINK}>
                Place on TartanConnect
              </a>
            ) : (
              <LocationLink location={event.location} />
            )}
          </p>
        )}
        {note && <p>{note}</p>}
      </div>
      {(added || canAdd) && (
        <Button
          size="sm"
          aria-label={`${added ? "Remove" : "Add"} ${event.title}`}
          className="max-md:h-11"
          onClick={() => void toggleAdded(event)}
        >
          {added ? "Remove" : "Add"}
        </Button>
      )}
    </li>
  );
}
