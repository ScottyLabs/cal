import { minutesOn, timeOn } from "../../utils/days";
import { endOf, hasHours, overlapOf, type Session, startOf } from "../../utils/session";

/** Free time on a day, in minutes from midnight. */
export type Free = { start: number; end: number };

/** Before and after these nobody looks for something to do. */
const DAY: Free = { start: 8 * 60, end: 23 * 60 };
/** Less is the way to the next thing. */
const SHORTEST = 30;
const QUARTER = 15;

/** The time between what the person goes to, from now on. */
export function freeOn(sessions: Session[], day: Date, now: Date): Free[] {
  const passed = minutesOn(day, now);
  const busy = sessions
    .filter((session) => session.going && hasHours(session))
    .map((session) => ({
      start: minutesOn(day, startOf(session)),
      end: minutesOn(day, endOf(session)),
    }))
    .sort((a, b) => a.start - b.start);

  const free: Free[] = [];
  let start = Math.max(DAY.start, Math.ceil(passed / QUARTER) * QUARTER);
  for (const next of [...busy, { start: DAY.end, end: DAY.end }]) {
    const end = Math.min(next.start, DAY.end);
    if (end - start >= SHORTEST) free.push({ start, end });
    start = Math.max(start, next.end);
  }
  return free;
}

/** What the person could go to in their free time, or drop in to for a while. */
export function fitting(sessions: Session[], day: Date, free: Free) {
  const from = timeOn(day, free.start).getTime();
  const to = timeOn(day, free.end).getTime();
  return sessions.filter((session) => {
    if (session.going || session.kind === "class" || !hasHours(session)) return false;
    const [start, end] = [startOf(session).getTime(), endOf(session).getTime()];
    const shared = Math.min(end, to) - Math.max(start, from);
    return shared >= Math.min(end - start, SHORTEST * 60_000) && !overlapOf(session, sessions);
  });
}
