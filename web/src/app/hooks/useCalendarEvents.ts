import { useMemo } from "react";
import type { EventInput } from "@fullcalendar/core";
import { type SavedOccurrence, useEventState } from "~/context/EventStateContext";
import { useUser } from "~/context/UserContext";
import { displayTitle } from "../utils/event";
import type { EventOccurrence } from "../utils/types";
import { useOrgColors } from "./useOrgColors";

const NO_PREVIEW: SavedOccurrence[] = [];

/** The current schedule's events plus the ones the user added, as shown on the calendar of every page. Events in `preview` that are not among them are shown as outlines. */
export function useCalendarEvents(preview = NO_PREVIEW): EventInput[] {
  const { courses, clubs, visibleCategories, loading } = useUser();
  const { savedEventIds, savedOccurrences } = useEventState();
  const orgColors = useOrgColors();

  return useMemo(() => {
    const calendarEvents = new Map<number, EventInput>();

    const show = (event: EventOccurrence, org: string, orgType?: string) => {
      calendarEvents.set(event.id, {
        id: event.id.toString(),
        title: displayTitle(event.title, org),
        start: event.start_datetime,
        end: event.end_datetime,
        allDay: event.is_all_day,
        extendedProps: {
          color: orgColors.get(event.org_id),
          location: event.location,
          org,
          org_type: orgType,
          event_timezone: event.event_timezone,
          description: event.description,
          source_url: event.source_url,
          event_id: event.event_id,
          org_id: event.org_id,
          category_id: event.category_id,
        },
      });
    };

    for (const orgs of [courses, clubs]) {
      orgs.forEach((org) => {
        org.categories.forEach((category) => {
          if (!visibleCategories.has(category.id)) return;
          (org.events[category.name] ?? []).forEach((event) => show(event, org.name, org.type));
        });
      });
    }

    // Org colors are only known once the schedule has loaded.
    if (!loading) {
      savedOccurrences
        .filter((event) => savedEventIds.has(event.event_id) && !calendarEvents.has(event.id))
        .forEach((event) => show(event, event.org));

      // A preview can come from a list of events, which has no ids of occurrences.
      const key = (eventId: number, start: string) => `${eventId} ${Date.parse(start)}`;
      const shown = new Set(
        [...calendarEvents.values()].map((e) => key(e.extendedProps!.event_id, e.start as string)),
      );
      preview
        .filter((event) => !shown.has(key(event.event_id, event.start_datetime)))
        .forEach((event) => {
          show(event, event.org);
          calendarEvents.get(event.id)!.classNames = "preview-event";
        });
    }

    return [...calendarEvents.values()];
  }, [
    courses,
    clubs,
    visibleCategories,
    loading,
    savedEventIds,
    savedOccurrences,
    preview,
    orgColors,
  ]);
}
