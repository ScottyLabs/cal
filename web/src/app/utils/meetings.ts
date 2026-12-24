import dayjs from "dayjs";
import { formatHours, formatTimeRange } from "./dateService";
import { groupBy } from "./helpers";
import type { EventOccurrence } from "./types";

export interface Meeting<T> {
  next: T;
  events: T[];
  /** "Tuesdays and Thursdays", "7:00 - 9:00 PM"; an all-day event has no hours. */
  rhythm: { days: string; hours?: string }[];
  /** The times that follow no rhythm. */
  dates: string[];
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const listFormat = new Intl.ListFormat("en-US");

// 1 for weekly, 2 for every other week. Breaks leave longer gaps, so most gaps decide.
function weeksBetween(starts: string[]) {
  if (starts.length < 3) return undefined;
  const gaps = starts
    .slice(1)
    .map((start, i) => Math.round(dayjs(start).diff(starts[i], "week", true)));
  return [1, 2].find((weeks) => gaps.filter((gap) => gap === weeks).length > gaps.length / 2);
}

/** Imports store a weekly meeting as one event per week. This reads them back as one meeting per title and place. `events` must be in order of start. */
export function groupMeetings<T extends EventOccurrence>(events: T[]): Meeting<T>[] {
  return groupBy(events, (event) => `${event.title}|${event.location}`).map((meeting) => {
    const slots = groupBy(meeting, (event) => {
      const start = dayjs(event.start_datetime).tz(event.event_timezone);
      const minutes = dayjs(event.end_datetime).diff(start, "minute");
      return `${start.format("d HH:mm")} ${minutes}`;
    }).map((slot) => {
      const { start_datetime, end_datetime, event_timezone, is_all_day } = slot[0]!;
      return {
        events: slot,
        weeks: weeksBetween(slot.map((event) => event.start_datetime)),
        day: dayjs(start_datetime).tz(event_timezone).day(),
        hours: is_all_day ? undefined : formatHours(start_datetime, end_datetime, event_timezone),
      };
    });

    const weekly = slots.filter((slot) => slot.weeks === 1);
    const rhythm = groupBy(weekly, (slot) => `${slot.hours}`).map((sameHours) => ({
      days: listFormat.format(
        sameHours
          .map((slot) => slot.day)
          .sort()
          .map((day) => `${DAYS[day]}s`),
      ),
      hours: sameHours[0]!.hours,
    }));
    for (const { weeks, day, hours } of slots) {
      if (weeks === 2) rhythm.push({ days: `Every other ${DAYS[day]}`, hours });
    }

    const dates = slots
      .filter((slot) => !slot.weeks)
      .flatMap((slot) => slot.events)
      .sort((a, b) => a.start_datetime.localeCompare(b.start_datetime))
      .map((event) =>
        formatTimeRange(
          event.start_datetime,
          event.end_datetime,
          event.event_timezone,
          event.is_all_day,
        ),
      );
    return { next: meeting[0]!, events: meeting, rhythm, dates };
  });
}
