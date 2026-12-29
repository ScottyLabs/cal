import { placeOf } from "./places";
import {
  hasEnd,
  endOf,
  overAt,
  hasHours,
  keyOf,
  sameThing,
  type Session,
  startOf,
} from "./session";

/** Meters between buildings by their codes, both ways. What is not in it is not known. */
export type Walks = Record<string, Record<string, number>>;

/** Meters in a minute. */
const PACE = 80;
const MINUTE = 60_000;
/** After more minutes than this, people do not come from there. */
const RECENT = 120;

const buildingOf = ({ location, campus }: Session) => placeOf(location, campus).building;

export type Walk = {
  /** What the person goes to right before, and its building. */
  from: Session;
  start: string;
  /** The building it leads to. */
  end: string;
  minutes: number;
  /** The minutes between the two. */
  gap: number;
  isTooFar: boolean;
};

/** What the person goes to not long before `session`, in another building. */
export function walkFrom(session: Session, sessions: Session[]) {
  const end = buildingOf(session);
  if (!end || !hasHours(session)) return undefined;
  const from = sessions
    .filter(
      (other) =>
        other.going &&
        !other.canceled &&
        // Open for hours, to come and go.
        other.kind !== "help" &&
        hasHours(other) &&
        keyOf(other) !== keyOf(session) &&
        startOf(other) < startOf(session) &&
        // Whoever goes to this one is not at its other time.
        (session.going || !sameThing(session, other)),
    )
    .reduce<Session | undefined>(
      (last, other) => (last && overAt(last) >= overAt(other) ? last : other),
      undefined,
    );
  const start = from && buildingOf(from);
  if (!start || start === end || !hasEnd(from)) return undefined;

  // Below zero while the one before is still on.
  const gap = Math.floor((startOf(session).getTime() - endOf(from).getTime()) / MINUTE);
  return gap < 0 || gap > RECENT ? undefined : { from, start, end, gap };
}

/** The walk to `session` from where the person is before it. Nothing when any of it is not certain. */
export function walkTo(session: Session, sessions: Session[], walks: Walks): Walk | undefined {
  const way = walkFrom(session, sessions);
  const meters = way && walks[way.start]?.[way.end];
  if (!way || meters === undefined) return undefined;
  const minutes = Math.ceil(meters / PACE);
  return { ...way, minutes, isTooFar: session.kind !== "help" && minutes > way.gap };
}
