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

/** How it fits what else the person has on that day. Nothing for what has no hours. `knowsWhenFree`: without it only what is known to be in the way. */
export function fitOf(session: Session, sessions: Session[], knowsWhenFree: boolean) {
  if (!hasHours(session)) return undefined;
  const [start, end] = [startOf(session), endOf(session)];
  const others = sessions.filter(
    (other) =>
      other.going &&
      // Open for hours, to come and go.
      other.kind !== "help" &&
      hasHours(other) &&
      keyOf(other) !== keyOf(session) &&
      !sameThing(session, other) &&
      dayKey(startOf(other)) === dayKey(start),
  );
  const overlap = others.find((other) => startOf(other) < end && endOf(other) > start);
  if (overlap) return { text: `Overlaps ${titleOf(overlap)}`, overlap };
  // The button says it.
  if (session.going || !knowsWhenFree) return undefined;

  const before = others.findLast((other) => endOf(other) <= start);
  if (before && start.getTime() - endOf(before).getTime() <= NEAR) {
    return { text: `You're free. ${titleOf(before)} ends at ${formatStart(endOf(before))}.` };
  }
  const after = others.find((other) => startOf(other) >= end);
  if (after && startOf(after).getTime() - end.getTime() <= NEAR) {
    return { text: `You're free until ${titleOf(after)} at ${formatStart(startOf(after))}` };
  }
  return { text: "You're free" };
}
