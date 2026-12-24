import type { EventInput } from "@fullcalendar/core";
import type { EventType } from "../types/EventType";

const DAY = 24 * 3600_000;
const COURSE_NUMBER = /^\d{2}-\d{3}/;

// All-day events, deadlines and month-long sales are not somewhere to be.
function hoursOf(start: unknown, end: unknown, allDay?: boolean) {
  const from = new Date(start as string).getTime();
  const to = new Date(end as string).getTime();
  return !allDay && to > from && to - from < DAY ? { from, to } : undefined;
}

/** Whose events on the student's calendar are at the same time as `event`: "15-122", "Origami Club", or the title of one from Google. */
export function overlapsOf(event: EventType, calendar: EventInput[]): string[] {
  const hours = hoursOf(event.start_datetime, event.end_datetime, event.is_all_day);
  if (!hours) return [];
  const names = calendar.flatMap((other) => {
    const otherHours = hoursOf(other.start, other.end, other.allDay);
    if (!otherHours || otherHours.from >= hours.to || otherHours.to <= hours.from) return [];
    const isSame =
      other.extendedProps?.event_id === event.id ||
      (other.title === event.title && otherHours.from === hours.from);
    if (isSame) return [];
    const org = other.extendedProps?.org as string | undefined;
    return COURSE_NUMBER.exec(org ?? "")?.[0] ?? org ?? other.title ?? [];
  });
  return [...new Set(names)];
}
