import { useMemo } from "react";
import type { EventInput } from "@fullcalendar/core";
import { useEventState } from "~/context/EventStateContext";
import { useUser } from "~/context/UserContext";
import type { EventOccurrence } from "../utils/types";

// Color map matching sidebar accordion colors
const accordionColorHexValues = ["#f26d6d", "#58c05c", "#c36df2", "#6da4f2", "#f2b06d"] as const;
// Added from an org that is not in the schedule, so it has no color of its own.
const NO_ORG_COLOR = "#6b7280";

function getColorForIndex(index: number): string {
  return accordionColorHexValues[index % accordionColorHexValues.length] ?? "#f26d6d";
}

/** The current schedule's events plus the ones the user added, as shown on the calendar of every page. */
export function useCalendarEvents(): EventInput[] {
  const { courses, clubs, visibleCategories, loading } = useUser();
  const { savedEventIds, savedOccurrences } = useEventState();

  return useMemo(() => {
    const calendarEvents = new Map<number, EventInput>();
    const orgColors = new Map<number, string>();

    const show = (event: EventOccurrence, org: string) => {
      const eventColor = orgColors.get(event.org_id) ?? NO_ORG_COLOR;
      calendarEvents.set(event.id, {
        id: event.id.toString(),
        title: event.title,
        start: event.start_datetime,
        end: event.end_datetime,
        allDay: event.is_all_day,
        backgroundColor: eventColor,
        borderColor: eventColor,
        extendedProps: {
          location: event.location,
          org,
          event_timezone: event.event_timezone,
          description: event.description,
          source_url: event.source_url,
          event_id: event.event_id,
          isSaved: savedEventIds.has(event.event_id),
          org_id: event.org_id,
          category_id: event.category_id,
        },
      });
    };

    for (const orgs of [courses, clubs]) {
      orgs.forEach((org, orgIndex) => {
        orgColors.set(org.org_id, getColorForIndex(orgIndex));

        org.categories.forEach((category) => {
          if (!visibleCategories.has(category.id)) return;
          (org.events[category.name] ?? []).forEach((event) => show(event, org.name));
        });
      });
    }

    // Org colors are only known once the schedule has loaded.
    if (!loading) {
      savedOccurrences
        .filter((event) => savedEventIds.has(event.event_id) && !calendarEvents.has(event.id))
        .forEach((event) => show(event, event.org));
    }

    return [...calendarEvents.values()];
  }, [courses, clubs, visibleCategories, loading, savedEventIds, savedOccurrences]);
}
