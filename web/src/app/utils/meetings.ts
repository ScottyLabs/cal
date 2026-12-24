import dayjs from "dayjs";
import { weekday } from "../components/calendar/DayNumber";
import { formatDay, formatStart } from "./calendarUtils";
import { formatHours, formatTimeRange } from "./dateService";
import { addDays, dayKey, fromKey } from "./days";
import { groupBy } from "./helpers";
import type { EventOccurrence, Series } from "./types";

export interface Meeting<T> {
  next: T;
  events: T[];
  /** "Tuesdays and Thursdays", "7:00 - 9:00 PM"; an all-day event has no hours. */
  rhythm: { days: string; hours?: string }[];
  /** The times that follow no rhythm. */
  dates: string[];
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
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

type Dated = Pick<Series, "start_datetime" | "event_timezone" | "is_all_day">;

/** When it starts for the person looking. An all-day event is on the same day everywhere. */
export const startsAt = ({ start_datetime, event_timezone, is_all_day }: Dated) =>
  is_all_day
    ? fromKey(dayjs(start_datetime).tz(event_timezone).format("YYYY-MM-DD"))
    : new Date(start_datetime);

/** "Next: Sat, 5 PM", with the date when that is not in the next seven days. "Now" for what began before today. */
export function nextDate(event: Dated) {
  const start = startsAt(event);
  const today = fromKey(dayKey(new Date()));
  if (start < today) return "Now";
  let day = formatDay(start);
  if (start < addDays(today, 1)) day = "Today";
  else if (start < addDays(today, 2)) day = "Tomorrow";
  else if (start < addDays(today, 7)) day = weekday(start);
  return `Next: ${event.is_all_day ? day : `${day}, ${formatStart(start)}`}`;
}

/** "Most Tuesdays and Thursdays, 7 PM", one for each time, as the clock of the person looking shows it. */
export function usualTimes({ usual_days, start_datetime, event_timezone }: Series) {
  const next = dayjs(start_datetime).tz(event_timezone);
  const slots = usual_days.map(({ day, time }) => {
    const index = DAY_CODES.indexOf(day);
    if (!time) return { day: DAYS[index], time };
    const date = dayjs(next.format("YYYY-MM-DD")).day(index).format("YYYY-MM-DD");
    const start = dayjs.tz(`${date}T${time}`, event_timezone).toDate();
    return { day: DAYS[start.getDay()], time: formatStart(start) };
  });
  return groupBy(slots, ({ time }) => `${time}`).map((group) => {
    const days = `Most ${listFormat.format(group.map(({ day }) => `${day}s`))}`;
    return group[0]!.time ? `${days}, ${group[0]!.time}` : days;
  });
}

/** "every week", "most Mondays" or "12 more dates", with the time where it is not that of the next date. */
export function rhythmOf(series: Series) {
  if (series.repeats === "weekly") return "every week";
  const time = `, ${formatStart(new Date(series.start_datetime))}`;
  const usual = usualTimes(series).map((text) => text.replace(time, "").replace("Most", "most"));
  if (usual.length > 0) return usual.join(", ");
  return series.more_dates > 0
    ? `${series.more_dates} more ${series.more_dates === 1 ? "date" : "dates"}`
    : undefined;
}
