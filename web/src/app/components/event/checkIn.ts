import { formatLongDay, formatStart } from "../../utils/calendarUtils";
import { dayKey } from "../../utils/days";
import { overAt, type Session, startOf } from "../../utils/session";
import type { Guest, GuestCounts } from "../../utils/types";

/** As in the API: before it starts and after it ends. */
const AROUND = 2 * 3_600_000;

/** Whether people can be checked in at that time. */
export const isDoorOpen = (session: Session, now: Date) =>
  now.getTime() >= startOf(session).getTime() - AROUND &&
  now.getTime() <= overAt(session).getTime() + AROUND;

/** What the screen says while there is no code. */
export function whenOpen(session: Session, now: Date) {
  const opens = new Date(startOf(session).getTime() - AROUND);
  if (now >= opens) return "Check-in is closed";
  const day = dayKey(opens) === dayKey(now) ? "" : `${formatLongDay(opens)}, `;
  return `Check-in opens ${day ? `on ${day}` : "at "}${formatStart(opens)}`;
}

/** Whoever was let in from the waitlist is here, and one of all. */
export function countGuests(guests: Guest[]): GuestCounts {
  const count = (is: (guest: Guest) => unknown) => guests.filter(is).length;
  return {
    signed_up: count(({ waiting }) => !waiting),
    waiting: count(({ waiting }) => waiting),
    here: count(({ here }) => here),
    of: count(({ here, waiting }) => here || !waiting),
  };
}
