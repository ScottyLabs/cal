import { formatBlockHours, formatDay, formatLongDay, formatStart } from "../../utils/calendarUtils";
import { zoneName } from "../../utils/dateService";
import type { PosterEvent } from "../../utils/poster";
import { endOf, hasHours, type Session, startOf } from "../../utils/session";

/** ["Saturday, February 6", "1 - 3 PM"], on the clock of the person looking, which is named for an event in another timezone. */
export function timesOf(session: Session): [string, string] {
  const [start, end] = [startOf(session), endOf(session)];
  const day = formatLongDay(start);
  if (session.all_day) {
    const last = formatLongDay(new Date(Math.max(start.getTime(), end.getTime() - 1)));
    return [day, last === day ? "All day" : `Until ${last}`];
  }
  const zone = zoneName(end);
  const suffix = zone === zoneName(end, session.timezone) ? "" : ` ${zone}`;
  if (hasHours(session)) return [day, formatBlockHours(start, end) + suffix];
  return [
    `${day}, ${formatStart(start)}`,
    `Until ${formatLongDay(end)}, ${formatStart(end)}${suffix}`,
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

/** "Moved from 5 PM" */
export function movedFrom(session: Session) {
  if (!session.moved_from || endOf(session) < new Date()) return undefined;
  const before = new Date(session.moved_from);
  return `Moved from ${momentOf(before, startOf(session), hasHours(session))}`;
}
