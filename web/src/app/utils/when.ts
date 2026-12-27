import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import type { EventType } from "../types/EventType";
import { instantOf } from "./clock";

dayjs.extend(utc);
dayjs.extend(timezone);

const DAY = 24 * 60;

/** When an event is, as a clock on the wall shows it in the event's timezone. */
export type When = {
  allDay: boolean;
  startDate: string; // YYYY-MM-DD, or empty while it is being typed
  startTime: string; // HH:mm
  endDate: string; // the last day, for an all-day event
  endTime: string;
  /** Kept when the start moves. */
  minutes: number;
  /** The end date was chosen, so a new end time does not move it. */
  endDateChosen: boolean;
};

const at = (date: string, time: string) => dayjs.utc(`${date}T${time}`);
const startOf = (when: When) => at(when.startDate, when.allDay ? "00:00" : when.startTime);
const endOf = (when: When) => at(when.endDate, when.allDay ? "00:00" : when.endTime);

export const isComplete = ({ allDay, startDate, startTime, endDate, endTime }: When) =>
  Boolean(startDate && endDate && (allDay || (startTime && endTime)));

export const endsBeforeStart = (when: When) => endOf(when).isBefore(startOf(when));

function withLength(when: When): When {
  if (!isComplete(when) || endsBeforeStart(when)) return when;
  return { ...when, minutes: endOf(when).diff(startOf(when), "minute") };
}

const EVENING = 18;

/** One hour this evening, or tomorrow evening once it is late: when most clubs meet. */
export function thisEvening(timeZone: string): When {
  const now = dayjs().tz(timeZone);
  const start = (now.hour() < EVENING ? now : now.add(1, "day")).hour(EVENING);
  const end = start.add(1, "hour");
  return {
    allDay: false,
    startDate: start.format("YYYY-MM-DD"),
    startTime: start.format("HH:00"),
    endDate: end.format("YYYY-MM-DD"),
    endTime: end.format("HH:00"),
    minutes: 60,
    endDateChosen: false,
  };
}

/** From one time on the calendar to another, as the clocks there show them. */
export function whenBetween(from: Date, to: Date, timeZone: string): When {
  const there = (date: Date) => dayjs(instantOf(date)).tz(timeZone);
  const [start, end] = [there(from), there(to)];
  return withLength({
    allDay: false,
    startDate: start.format("YYYY-MM-DD"),
    startTime: start.format("HH:mm"),
    endDate: end.format("YYYY-MM-DD"),
    endTime: end.format("HH:mm"),
    minutes: 60,
    endDateChosen: end.diff(start, "minute") >= DAY,
  });
}

export function whenOf(event: EventType, timeZone: string): When {
  const start = dayjs(event.start_datetime).tz(timeZone);
  let end = dayjs(event.end_datetime).tz(timeZone);
  // An all-day event ends at midnight after its last day.
  if (event.is_all_day && end.isAfter(start)) end = end.subtract(1, "minute");
  return withLength({
    ...thisEvening(timeZone),
    ...(!event.is_all_day && { startTime: start.format("HH:mm"), endTime: end.format("HH:mm") }),
    allDay: event.is_all_day,
    startDate: start.format("YYYY-MM-DD"),
    endDate: end.format("YYYY-MM-DD"),
    endDateChosen: end.diff(start, "minute") >= DAY,
  });
}

/** Moving the start moves the end. */
export function moveStart(when: When, change: { startDate?: string; startTime?: string }): When {
  const next = { ...when, ...change };
  if (!next.startDate || (!next.allDay && !next.startTime)) return next;
  const end = startOf(next).add(next.minutes, "minute");
  return {
    ...next,
    endDate: end.format("YYYY-MM-DD"),
    endTime: next.allDay ? next.endTime : end.format("HH:mm"),
  };
}

/** An end time earlier than the start is the next morning, if that makes the event at most 12 hours long. */
export function moveEndTime(when: When, endTime: string): When {
  const next = { ...when, endTime };
  if (when.endDateChosen || !next.startDate || !next.startTime || !endTime) return withLength(next);
  const start = startOf(next);
  const sameDay = at(next.startDate, endTime);
  const nextDay = sameDay.add(1, "day");
  const overnight = sameDay.isBefore(start) && nextDay.diff(start, "minute") <= DAY / 2;
  return withLength({ ...next, endDate: (overnight ? nextDay : sameDay).format("YYYY-MM-DD") });
}

export const moveEndDate = (when: When, endDate: string) =>
  withLength({ ...when, endDate, endDateChosen: true });

export const setAllDay = (when: When, allDay: boolean) => withLength({ ...when, allDay });

/** A day and a time, as a clock on the wall shows them. */
export type Clock = { date: string; time: string };

// An all-day event keeps a time that is not shown, so what is measured from it stays when that is switched.
const measuredFrom = (when: When) => at(when.startDate, when.startTime || "00:00");

/** What the clock shows so many minutes before the start. */
export function beforeStart(when: When, minutes: number): Clock {
  const then = measuredFrom(when).subtract(minutes, "minute");
  return { date: then.format("YYYY-MM-DD"), time: then.format("HH:mm") };
}

/** How many minutes before the start that is. Below zero when it is after it. */
export const minutesBefore = (when: When, { date, time }: Clock) =>
  measuredFrom(when).diff(at(date, time), "minute");

export const daysBefore = (when: When, date: string) =>
  dayjs.utc(when.startDate).diff(dayjs.utc(date), "day");

export const dayBefore = (when: When, days: number) =>
  dayjs.utc(when.startDate).subtract(days, "day").format("YYYY-MM-DD");

export function clockOf(instant: string, timeZone: string): Clock {
  const then = dayjs(instant).tz(timeZone);
  return { date: then.format("YYYY-MM-DD"), time: then.format("HH:mm") };
}

export const toInstant = ({ date, time }: Clock, timeZone: string) =>
  dayjs.tz(`${date}T${time}`, timeZone).toISOString();

export function toInstants(when: When, timeZone: string) {
  const instant = (date: string, time: string) => toInstant({ date, time }, timeZone);
  if (!when.allDay) {
    return {
      start_datetime: instant(when.startDate, when.startTime),
      end_datetime: instant(when.endDate, when.endTime),
    };
  }
  const dayAfter = at(when.endDate, "00:00").add(1, "day").format("YYYY-MM-DD");
  return {
    start_datetime: instant(when.startDate, "00:00"),
    end_datetime: instant(dayAfter, "00:00"),
  };
}
