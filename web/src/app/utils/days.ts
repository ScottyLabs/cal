import { campusNow } from "./clock";

/** From Sunday, as `getDay` counts them, with their names and as calendars write them. */
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Days as the person looking sees them, written YYYY-MM-DD. */
export const dayKey = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");

export const fromKey = (key: string) => new Date(`${key}T00:00`);

export const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** Whether the name of the day is enough to say which one: up to six days after today. */
export const isThisWeek = (date: Date) => date < addDays(campusNow(), 7);

export const startOfWeek = (date: Date) => addDays(date, -date.getDay());

export const daysFrom = (start: Date, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(start, i));

/** The six weeks a month view shows. */
export const monthStart = (date: Date) =>
  startOfWeek(new Date(date.getFullYear(), date.getMonth(), 1));

const DAY = 24 * 60;

/** How far into its week it is: 0 on Sunday at midnight, 1 a week later. */
export const shareOfWeek = (date: Date) =>
  (date.getDay() + (date.getHours() * 60 + date.getMinutes()) / DAY) / 7;

/** How long after the start of `day` it is, on the clock. Below zero or above 1440 on another day. */
export function minutesOn(day: Date, date: Date) {
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((midnight.getTime() - day.getTime()) / (DAY * 60_000));
  return days * DAY + date.getHours() * 60 + date.getMinutes();
}

export const timeOn = (day: Date, minutes: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
