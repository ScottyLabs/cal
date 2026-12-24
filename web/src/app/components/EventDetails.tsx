"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DialogTitle } from "@headlessui/react";

import { useEventState } from "~/context/EventStateContext";
import { useGcalEvents } from "~/context/GCalEventsContext";
import { useUser } from "~/context/UserContext";
import { useOrgColors } from "../hooks/useOrgColors";
import { EventType } from "../types/EventType";
import { fetchEvent, fetchTagsForEvent } from "../utils/api/events";
import { formatTimeRange } from "../utils/dateService";
import { displayTitle, hasPage, hostPath, isFromCatalog } from "../utils/event";
import { TagType } from "../utils/types";
import LocationLink from "./LocationLink";
import Button, { buttonClass } from "./ui/Button";
import { LoadError } from "./ui/States";

// Where every class of the catalog is unless it says otherwise.
const HOME_CAMPUS = "Pittsburgh, Pennsylvania";

// Google Calendar feeds send HTML descriptions; the rest are plain text.
function plainText(description: string) {
  // TartanConnect cuts this label off.
  description = description.replace("All Students ( Undergraduate and ...", "All students");
  if (!/<(html|p|br|div|span|a|b|ul)\b/i.test(description)) return description;
  const html = description.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n");
  return new DOMParser().parseFromString(html, "text/html").body.textContent?.trim();
}

export default function EventDetails({ onClose }: { onClose: () => void }) {
  const { selectedEvent, modalData, openUpdate, toggleAdded, savedEventIds } = useEventState();
  const { isGoogleConnected } = useGcalEvents();
  const { courses, clubs, visibleCategories } = useUser();
  const orgColors = useOrgColors();
  const [full, setFull] = useState<EventType>();
  const [tags, setTags] = useState<TagType[]>([]);
  // Events from the user's own Google Calendar have no id here and nothing more to load.
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">(
    selectedEvent ? "loading" : "loaded",
  );

  useEffect(() => {
    if (!selectedEvent || status !== "loading") return;
    Promise.all([fetchEvent(selectedEvent), fetchTagsForEvent(selectedEvent)])
      .then(([event, eventTags]) => {
        setFull(event);
        setTags(eventTags);
        setStatus("loaded");
      })
      .catch((err) => {
        console.error("Failed to load event", selectedEvent, err);
        setStatus("failed");
      });
  }, [selectedEvent, status]);

  // What was clicked wins: one occurrence of a series has its own time, the full event has the first.
  const event = { ...full, ...modalData.savedEventDetails } as EventType;
  const loading = status === "loading";
  const orgColor = orgColors.get(Number(event.org_id));
  const added = savedEventIds.has(event.id);
  const org = [...courses, ...clubs].find(({ org_id }) => org_id === Number(event.org_id));
  // A course in the schedule can still show sections that are not.
  const inSchedule =
    !!org &&
    visibleCategories.has(Number(event.category_id)) &&
    Object.values(org.events).some((events) => events.some((e) => e.event_id === event.id));
  // An event of the schedule is on the calendar already; adding it only copies it to Google.
  const canAdd = added || !inSchedule || isGoogleConnected;
  const isRegister = event.event_type === "CLUB";

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-col gap-1 text-muted">
        <DialogTitle className="mb-0.5 break-words pr-8 text-lg font-medium leading-snug text-ink">
          {displayTitle(event.title, event.org)}
        </DialogTitle>
        {event.org ? (
          <p className="flex items-baseline gap-2">
            {orgColor && (
              <span
                style={{ background: orgColor }}
                className="h-2 w-2 flex-shrink-0 rounded-full"
              />
            )}
            <Link
              href={hostPath(event)}
              onClick={onClose}
              className="text-ink underline decoration-line underline-offset-4 hover:decoration-current"
            >
              {event.org}
            </Link>
          </p>
        ) : (
          <p>{selectedEvent ? "\u00a0" : "From Google Calendar"}</p>
        )}
        <p>
          {formatTimeRange(
            event.start_datetime,
            event.end_datetime,
            event.event_timezone,
            event.is_all_day,
          )}
        </p>
        {event.location && !(isFromCatalog(event) && event.location === HOME_CAMPUS) && (
          <p className="break-words">
            <LocationLink location={event.location} />
          </p>
        )}
      </div>
      {event.description && !isFromCatalog(event) && (
        <p className="max-h-36 overflow-y-auto whitespace-pre-line break-words">
          {plainText(event.description)}
        </p>
      )}
      {tags.length > 0 && (
        <p className="text-[13px] text-muted">
          {tags.map((tag) => tag.name.toLowerCase()).join(", ")}
        </p>
      )}
      {status === "failed" && (
        <LoadError onRetry={() => setStatus("loading")}>Could not load all details.</LoadError>
      )}
      {selectedEvent && (canAdd || hasPage(event) || full?.user_is_admin) && (
        <div
          className={`flex gap-2 pt-1 max-md:[&>*]:h-11 max-md:[&>*]:flex-1 ${loading ? "invisible" : ""}`}
        >
          {hasPage(event) && (
            <a
              href={event.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({
                variant: isRegister && (added || inSchedule) ? "primary" : "neutral",
              })}
            >
              {isRegister ? "Register" : "Learn more"}
            </a>
          )}
          {full?.user_is_admin && <Button onClick={() => openUpdate(full, tags)}>Edit</Button>}
          {canAdd && (
            <Button
              variant={added || inSchedule ? "neutral" : "primary"}
              onClick={() => {
                void toggleAdded(event);
                onClose();
              }}
            >
              {added ? "Remove" : inSchedule ? "Add to Google" : "Add"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
