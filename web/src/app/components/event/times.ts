import {
  formatBlockHours,
  formatDay,
  formatLongDay,
  formatStart,
  unbroken,
} from "../../utils/calendarUtils";
import { campusNow, clockName, onCampus } from "../../utils/clock";
import type { PosterEvent } from "../../utils/poster";
import { endOf, overAt, hasHours, type Session, startOf } from "../../utils/session";

/** ["Saturday, February 6", "1 - 3 PM"], with the name of our clock for someone who is on another one, or an event that is. */
export function timesOf(
  session: Pick<Session, "start" | "end" | "all_day" | "timezone">,
): [string, string] {
  const [start, end] = [startOf(session), endOf(session)];
  const day = formatLongDay(start);
  if (session.all_day) {
    const last = formatLongDay(new Date(Math.max(start.getTime(), end.getTime() - 1)));
    return [day, last === day ? "All day" : `Until ${last}`];
  }
  const zone = clockName(end, session.timezone);
  const suffix = zone ? ` ${zone}` : "";
  if (hasHours(session)) return [day, formatBlockHours(start, end) + suffix];
  return [
    `${day}, ${formatStart(start)}`,
    `Until ${formatLongDay(end)}, ${unbroken(formatStart(end))}${suffix}`,
  ];
}

export const posterOf = (session: Session): PosterEvent => ({
  title: session.title,
  start: startOf(session),
  end: endOf(session),
  allDay: !hasHours(session),
  poster: session.poster,
  picture: session.picture,
});

/** "5 PM", or with its day when that is another one than that of `other`: "Fri, Jan 22, 5 PM". */
export function momentOf(at: Date, other: Date, withTime: boolean) {
  const day = formatDay(at) === formatDay(other) ? "" : formatDay(at);
  return [day, withTime ? formatStart(at) : ""].filter(Boolean).join(", ");
}

/** Of an event that is not over on the day it starts. */
export function lastDayOf(session: Session) {
  const last = formatDay(new Date(endOf(session).getTime() - 1));
  return !hasHours(session) && last !== formatDay(startOf(session)) ? last : undefined;
}

/** "Moved from 5 PM" */
export function movedFrom(session: Session) {
  if (!session.moved_from || overAt(session) < campusNow()) return undefined;
  const before = onCampus(session.moved_from);
  return `Moved from ${momentOf(before, startOf(session), hasHours(session))}`;
}
