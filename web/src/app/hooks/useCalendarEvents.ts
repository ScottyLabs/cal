import { useMemo } from "react";
import type { EventInput } from "@fullcalendar/core";
import { useEventState } from "~/context/EventStateContext";
import { useUser } from "~/context/UserContext";

// Color map matching sidebar accordion colors
const accordionColorHexValues = ["#f26d6d", "#58c05c", "#c36df2", "#6da4f2", "#f2b06d"] as const;

function getColorForIndex(index: number): string {
  return accordionColorHexValues[index % accordionColorHexValues.length] ?? "#f26d6d";
}

/** The current schedule's events, as shown on the calendar of every page. */
export function useCalendarEvents(): EventInput[] {
  const { courses, clubs, visibleCategories } = useUser();
  const { savedEventIds } = useEventState();

  return useMemo(() => {
    const calendarEvents: EventInput[] = [];

    for (const orgs of [courses, clubs]) {
      orgs.forEach((org, orgIndex) => {
        const eventColor = getColorForIndex(orgIndex);

        org.categories.forEach((category) => {
          const isCategoryVisible = visibleCategories.has(category.id);

          (org.events[category.name] ?? []).forEach((event) => {
            const eventId = event.event_id ?? event.id;
            const isSaved = savedEventIds.has(eventId);

            // Show if: category is visible OR event is saved to personal calendar
            if (isCategoryVisible || isSaved) {
              calendarEvents.push({
                id: event.id.toString(),
                title: event.title,
                start: event.start_datetime,
                end: event.end_datetime,
                allDay: event.is_all_day,
                backgroundColor: eventColor,
                borderColor: eventColor,
                classNames: [orgs === courses ? "temp-course-event" : "temp-club-event"],
                extendedProps: {
                  location: event.location,
                  description: event.description,
                  source_url: event.source_url,
                  event_id: eventId,
                  isSaved: isSaved,
                  categoryHidden: !isCategoryVisible,
                  org_id: event.org_id,
                  category_id: event.category_id,
                },
              });
            }
          });
        });
      });
    }

    return calendarEvents;
  }, [courses, clubs, visibleCategories, savedEventIds]);
}
