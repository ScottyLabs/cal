import { addDays, dayKey, fromKey } from "../../utils/days";
import { placeOf, placeText } from "../../utils/places";
import { belongsTo, overAt, hasHours, nameOf, type Session, startOf } from "../../utils/session";

/** Something to be at. */
export type Stop = {
  key: string;
  name: string;
  place: string;
  start: Date;
  end: Date;
  /** The course or club it is for, which has a color. */
  host: number;
};

const toStop = (session: Session): Stop => ({
  key: `${session.event_id}/${session.start}`,
  name: nameOf(session),
  place: placeText(session.location),
  start: startOf(session),
  end: overAt(session),
  host: belongsTo(session),
});

/** What is at a time on that day, in order. */
function on(sessions: Session[], day: string) {
  const [from, to] = [fromKey(day), addDays(fromKey(day), 1)];
  return sessions
    .filter((session) => hasHours(session) && !session.canceled)
    .filter((session) => startOf(session) >= from && startOf(session) < to)
    .sort((a, b) => startOf(a).getTime() - startOf(b).getTime())
    .map((session) => ({ session, stop: toStop(session) }));
}

/** What the person goes to on a day. Two things at the same time are one stop. */
export function stopsOn(sessions: Session[], day: string): Stop[] {
  const stops: Stop[] = [];
  const going = on(sessions, day).filter(({ session }) => session.going);
  for (const { stop } of going) {
    const last = stops.at(-1);
    if (last && stop.start < last.end) {
      last.name += `, ${stop.name}`;
      last.place = [...new Set([last.place, stop.place])].filter(Boolean).join(", ");
      last.end = new Date(Math.max(last.end.getTime(), stop.end.getTime()));
    } else stops.push(stop);
  }
  return stops;
}

/** For someone without a schedule here: events in buildings that people know, one after the other. */
export function campusOn(sessions: Session[], day: string): Stop[] {
  const stops: Stop[] = [];
  for (const { session, stop } of on(sessions, day)) {
    const isKnown = session.kind === "event" && placeOf(session.location).building;
    if (isKnown && stop.start >= (stops.at(-1)?.end ?? stop.start)) stops.push(stop);
  }
  return stops;
}

/** What is still to come on campus until the next morning, each once. */
export function tonightOf(sessions: Session[], now: Date) {
  const morning = addDays(fromKey(dayKey(now)), now.getHours() < 6 ? 0 : 1);
  morning.setHours(6);
  return sessions
    .filter(({ kind, canceled }) => kind === "event" && !canceled)
    .filter((session) => hasHours(session) && overAt(session) > now && startOf(session) < morning)
    .map(({ event_id }) => String(event_id));
}
