import { formatStart } from "../../utils/calendarUtils";
import { dayKey } from "../../utils/days";
import {
  endOf,
  hasHours,
  keyOf,
  sameThing,
  type Session,
  startOf,
  titleOf,
} from "../../utils/session";

/** What is this close before or after is worth knowing. */
const NEAR = 95 * 60_000;

/** How it fits what else the person has on that day. Nothing for what has no hours. */
export function fitOf(session: Session, sessions: Session[]) {
  if (!hasHours(session)) return session.going ? { text: "In your week" } : undefined;
  const [start, end] = [startOf(session), endOf(session)];
  const others = sessions.filter(
    (other) =>
      other.going &&
      hasHours(other) &&
      keyOf(other) !== keyOf(session) &&
      !sameThing(session, other) &&
      dayKey(startOf(other)) === dayKey(start),
  );
  const overlap = others.find((other) => startOf(other) < end && endOf(other) > start);
  if (overlap) return { text: `Overlaps ${titleOf(overlap)}`, overlap };
  if (session.going) return { text: "In your week" };

  const before = others.filter((other) => endOf(other) <= start).at(-1);
  if (before && start.getTime() - endOf(before).getTime() <= NEAR) {
    return { text: `You are free, ${titleOf(before)} ends at ${formatStart(endOf(before))}` };
  }
  const after = others.find((other) => startOf(other) >= end);
  if (after && startOf(after).getTime() - end.getTime() <= NEAR) {
    return { text: `You are free until ${titleOf(after)} at ${formatStart(startOf(after))}` };
  }
  return { text: "You are free then" };
}
