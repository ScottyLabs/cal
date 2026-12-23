"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DialogTitle } from "@headlessui/react";

import { useEventState } from "../../context/EventStateContext";
import { EventType } from "../types/EventType";
import { fetchEvent, fetchTagsForEvent } from "../utils/api/events";
import { formatTimeRange } from "../utils/dateService";
import { TagType } from "../utils/types";
import LocationLink from "./LocationLink";

const NEUTRAL_BUTTON =
  "rounded-lg bg-gray-100 px-3 py-1.5 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600";

// Google Calendar feeds send HTML descriptions; the rest are plain text.
function plainText(description: string) {
  if (!/<(html|p|br|div|span|a|b|ul)\b/i.test(description)) return description;
  const html = description.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n");
  return new DOMParser().parseFromString(html, "text/html").body.textContent?.trim();
}

export default function EventDetails({ onClose }: { onClose: () => void }) {
  const { selectedEvent, modalData, openUpdate, toggleAdded, savedEventIds } = useEventState();
  const [full, setFull] = useState<EventType>();
  const [tags, setTags] = useState<TagType[]>([]);
  // Events from the user's own Google Calendar have no id here and nothing more to load.
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">(
    selectedEvent ? "loading" : "loaded",
  );

  useEffect(() => {
    if (!selectedEvent) return;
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
  }, [selectedEvent]);

  // What was clicked wins: one occurrence of a series has its own time, the full event has the first.
  const event = { ...full, ...modalData.savedEventDetails } as EventType;
  const loading = status === "loading";
  // Feeds and the course catalog are where an event was imported from, not a page about it.
  const page = /^https?:\/\/(?!.*(\.ics\b|\/SOCServlet\/))/i.test(event.source_url ?? "");

  return (
    <div className="flex flex-col gap-3 text-sm max-md:min-h-56">
      <div className="text-gray-500 dark:text-gray-400">
        <DialogTitle className="mb-1 pr-6 text-lg text-gray-900 dark:text-gray-100">
          {event.title}
        </DialogTitle>
        <p>
          {formatTimeRange(
            event.start_datetime,
            event.end_datetime,
            event.event_timezone,
            event.is_all_day,
          )}
        </p>
        {event.location && (
          <p className="break-words">
            <LocationLink location={event.location} />
          </p>
        )}
        {event.org ? (
          <p>
            Hosted by{" "}
            <Link
              href={`/orgs/${event.org_id}`}
              onClick={onClose}
              className="underline decoration-gray-300 underline-offset-2 hover:decoration-current dark:decoration-gray-600"
            >
              {event.org}
            </Link>
          </p>
        ) : (
          loading && <p>{"\u00a0"}</p>
        )}
      </div>
      {(event.description || loading) && (
        <p className="max-h-28 overflow-y-auto whitespace-pre-line break-words text-gray-700 dark:text-gray-300">
          {event.description ? plainText(event.description) : "\u00a0"}
        </p>
      )}
      {tags.length > 0 && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {tags.map((tag) => tag.name.toLowerCase()).join(", ")}
        </p>
      )}
      {status === "failed" && (
        <p className="text-gray-500 dark:text-gray-400">Could not load all details.</p>
      )}
      {selectedEvent && (
        <div className={`flex gap-2 max-md:mt-auto ${loading ? "invisible" : ""}`}>
          {page && (
            <a
              href={event.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className={NEUTRAL_BUTTON}
            >
              {event.event_type === "CLUB" ? "Register" : "Learn more"}
            </a>
          )}
          {full?.user_is_admin && (
            <button className={NEUTRAL_BUTTON} onClick={() => openUpdate(full, tags)}>
              Edit
            </button>
          )}
          <button
            className={`rounded-lg px-3 py-1.5 text-white ${
              savedEventIds.has(event.id) ? "bg-blue-300" : "bg-blue-500 hover:bg-blue-600"
            }`}
            onClick={() => {
              void toggleAdded(event);
              onClose();
            }}
          >
            {savedEventIds.has(event.id) ? "Remove" : "Add"}
          </button>
        </div>
      )}
    </div>
  );
}
