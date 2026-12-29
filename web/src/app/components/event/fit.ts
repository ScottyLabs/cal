import { formatStart } from "../../utils/calendarUtils";
import {
  endOf,
  hasEnd,
  overAt,
  hasHours,
  sameThing,
  type Session,
  startOf,
  titleOf,
  overlapOf,
} from "../../utils/session";

/** What is this close before or after is worth knowing. */
const NEAR = 95 * 60_000;

/** How it fits what else the person has. Nothing for what has no hours. `knowsWhenFree`: without it only what is known to be in the way. */
export function fitOf(session: Session, sessions: Session[], knowsWhenFree: boolean) {
  if (!hasHours(session)) return undefined;
  const overlap = overlapOf(session, sessions);
  if (overlap) return { text: `Overlaps ${titleOf(overlap)}`, overlap };
  // The button says it.
  if (session.going || session.is_far || !knowsWhenFree) return undefined;

  const [start, end] = [startOf(session), overAt(session)];
  const others = sessions
    .filter(
      (other) =>
        other.going &&
        // Open for hours, to come and go.
        other.kind !== "help" &&
        hasHours(other) &&
        !sameThing(session, other),
    )
    .sort((a, b) => startOf(a).getTime() - startOf(b).getTime());
  // Help is open for longer than anyone stays.
  if (others.some((other) => startOf(other) < end && overAt(other) > start)) return undefined;
  const before = others.findLast((other) => overAt(other) <= start);
  if (before && hasEnd(before) && start.getTime() - endOf(before).getTime() <= NEAR) {
    return { text: `You're free. ${titleOf(before)} ends at ${formatStart(endOf(before))}.` };
  }
  const after = others.find((other) => startOf(other) >= end);
  if (after && startOf(after).getTime() - end.getTime() <= NEAR) {
    return { text: `You're free until ${titleOf(after)} at ${formatStart(startOf(after))}` };
  }
  return { text: "You're free" };
}
