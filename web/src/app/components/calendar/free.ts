import { minutesOn, timeOn } from "../../utils/days";
import { groupBy } from "../../utils/helpers";
import {
  isFollowed,
  overAt,
  hasHours,
  isLecture,
  overlapOf,
  ownFirst,
  sameThing,
  type Session,
  startOf,
} from "../../utils/session";

/** Free time on a day, in minutes from midnight. */
export type Free = { start: number; end: number };

/** Before and after these nobody looks for something to do. */
export const DAY: Free = { start: 8 * 60, end: 23 * 60 };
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
      end: minutesOn(day, overAt(session)),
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

/** Whether it is another section the person could be in, and not of another semester or campus. */
function isOption(section: Session, sessions: Session[]) {
  const mine = sessions.filter(
    (s) => s.kind === "class" && s.going && s.host_id === section.host_id,
  );
  return mine.length === 0 || mine.some((session) => sameThing(session, section));
}

/** Those of `fitting` that are events and overlap nothing that the person goes to. */
export const wholly = (found: Session[], sessions: Session[]) =>
  found.filter((session) => session.kind === "event" && !overlapOf(session, sessions));

/** What the person could go to in their free time: events that start then, and what they can drop in to for a while or sit in on in the courses they follow. */
export function fitting(sessions: Session[], day: Date, free: Free, followed: Set<number>) {
  const from = timeOn(day, free.start).getTime();
  const to = timeOn(day, free.end).getTime();
  const enough = SHORTEST * 60_000;
  const found = sessions.filter((session) => {
    if (session.going || session.is_far || !hasHours(session)) return false;
    const [start, end] = [startOf(session).getTime(), overAt(session).getTime()];
    const isLong = Math.min(end, to) - Math.max(start, from) >= enough;
    if (session.kind === "event") {
      const isClear = !overlapOf(session, sessions);
      return start < from ? isLong && isClear : isLong || (start < to && isClear);
    }
    if (!isFollowed(session, followed)) return false;
    if (session.kind === "help") return isLong;
    return start >= from && end <= to && isOption(session, sessions);
  });
  // One of the sections at a time is enough.
  return groupBy(ownFirst(found), (session) =>
    session.kind === "class"
      ? [session.host_id, isLecture(session), session.start].join()
      : `${session.event_id}/${session.start}`,
  )
    .map(([first]) => first!)
    .sort((a, b) => startOf(a).getTime() - startOf(b).getTime());
}
