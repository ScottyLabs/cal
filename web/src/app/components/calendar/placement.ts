import { dayKey } from "../../utils/days";
import { hasHours, isLecture, type Session, startOf } from "../../utils/session";
import { groupBy } from "../../utils/helpers";

/** Something in one column of the week. Minutes count from midnight. */
export type Item = {
  /** More than one when sections of a course meet at the same time. */
  sessions: Session[];
  start: number;
  end: number;
};
/** `left` and `width` are shares of the column that is free beside `rails` strips. */
export type Block = Item & { left: number; width: number; rails: number };
/** Help sessions are strips at the side of the day, counted from the right. */
export type Rail = Item & { lane: number };

const MIDNIGHT = 24 * 60;
// Below this a block has no room for its title.
const SHORTEST = 30;
// What the person goes to is wider than what is only open to them.
const GOING_WEIGHT = 1.5;

const meet = (a: Item, b: Item) => a.start < b.end && b.start < a.end;
const isGoing = ({ sessions }: Item) => sessions[0]!.going;

function toItem(sessions: Session[], day: Date): Item {
  const minutes = (iso: string) => {
    const date = new Date(iso);
    const days = Math.round((date.setHours(0, 0, 0, 0) - day.getTime()) / (MIDNIGHT * 60_000));
    const time = new Date(iso);
    return days * MIDNIGHT + time.getHours() * 60 + time.getMinutes();
  };
  const start = Math.max(0, Math.min(minutes(sessions[0]!.start), MIDNIGHT - SHORTEST));
  const end = Math.min(MIDNIGHT, Math.max(minutes(sessions[0]!.end), start + SHORTEST));
  return { sessions, start, end };
}

/** Sections of a course at the same time are one block, unless the person goes to one. */
const foldKey = (session: Session) =>
  session.kind === "class" && !session.going
    ? [session.host_id, isLecture(session), session.start, session.end].join()
    : `${session.event_id}/${session.start}`;

function firstFree<T extends Item>(lanes: T[][], item: T) {
  const free = lanes.findIndex((lane) => !lane.some((other) => meet(other, item)));
  if (free >= 0) return free;
  lanes.push([]);
  return lanes.length - 1;
}

/** Splits items into runs that touch, so that a busy evening does not narrow the morning. */
function clusters(items: Item[]) {
  const groups: Item[][] = [];
  let end = -1;
  for (const item of [...items].sort((a, b) => a.start - b.start)) {
    if (item.start >= end) groups.push([]);
    groups.at(-1)!.push(item);
    end = Math.max(end, item.end);
  }
  return groups;
}

function placeCluster(items: Item[]): Omit<Block, "rails">[] {
  const lanes: Item[][] = [];
  const laneOf = new Map<Item, number>();
  [...items]
    .sort((a, b) => Number(isGoing(b)) - Number(isGoing(a)) || a.start - b.start || b.end - a.end)
    .forEach((item) => {
      const lane = firstFree(lanes, item);
      lanes[lane]!.push(item);
      laneOf.set(item, lane);
    });

  const weights = lanes.map((lane) => (lane.some(isGoing) ? GOING_WEIGHT : 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const share = (from: number, to: number) =>
    weights.slice(from, to).reduce((sum, weight) => sum + weight, 0) / total;

  return items.map((item) => {
    const lane = laneOf.get(item)!;
    let next = lane + 1;
    while (next < lanes.length && !lanes[next]!.some((other) => meet(other, item))) next++;
    return { ...item, left: share(0, lane), width: share(lane, next) };
  });
}

/** Where everything with hours goes in the column of `day`, which starts at midnight. */
export function layoutDay(sessions: Session[], day: Date): { blocks: Block[]; rails: Rail[] } {
  const tomorrow = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const today = sessions.filter(
    (session) =>
      hasHours(session) &&
      Date.parse(session.start) < tomorrow &&
      (Date.parse(session.end) > day.getTime() || Date.parse(session.start) >= day.getTime()),
  );
  const [strips, others] = [true, false].map((isStrip) =>
    today.filter((session) => (session.kind === "help" && !session.going) === isStrip),
  ) as [Session[], Session[]];

  const lanes: Rail[][] = [];
  const rails = strips
    .map((session): Rail => ({ ...toItem([session], day), lane: 0 }))
    .sort((a, b) => a.start - b.start);
  for (const rail of rails) {
    rail.lane = firstFree(lanes, rail);
    lanes[rail.lane]!.push(rail);
  }

  const items = groupBy(others, foldKey).map((group) => toItem(group, day));
  const blocks = clusters(items).flatMap((cluster) => {
    // Blocks side by side keep the same distance from the strips, or they would not line up.
    const beside = rails.filter((rail) => cluster.some((item) => meet(item, rail)));
    const width = Math.max(0, ...beside.map(({ lane }) => lane + 1));
    return placeCluster(cluster).map((block) => ({ ...block, rails: width }));
  });
  return { blocks: blocks.sort((a, b) => a.start - b.start), rails };
}

/** What a month lists under a day: what goes on all day, then what starts then. */
export const sessionsOn = (sessions: Session[], day: Date) => [
  ...allDayOn(sessions, day),
  ...sessions.filter((s) => hasHours(s) && dayKey(startOf(s)) === dayKey(day)),
];

/** What has no hours, for the row above them. A sale that runs for weeks is only there for those who go. */
export function allDayOn(sessions: Session[], day: Date) {
  const tomorrow = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const WEEK = 7 * MIDNIGHT * 60_000;
  return sessions.filter((session) => {
    const [start, end] = [Date.parse(session.start), Date.parse(session.end)];
    return (
      !hasHours(session) &&
      (session.going || end - start <= WEEK) &&
      start < tomorrow &&
      (end > day.getTime() || start === day.getTime())
    );
  });
}
