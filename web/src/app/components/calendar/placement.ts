import { addDays, dayKey, minutesOn } from "../../utils/days";
import { groupBy } from "../../utils/helpers";
import {
  belongsTo,
  isHeldBy,
  endOf,
  hasHours,
  isLecture,
  keyOf,
  ownFirst,
  type Session,
  startOf,
} from "../../utils/session";

/** Something in one column of the week. Minutes count from midnight. */
export type Item = {
  /** More than one when sections of a course meet at the same time, or its office hours overlap. */
  sessions: Session[];
  start: number;
  end: number;
};
/** `left` and `width` are shares of the column that is free beside `lanes` brackets. */
type Block = Item & {
  left: number;
  width: number;
  lanes: number;
  /** Several things there was no room for. */
  isMore?: boolean;
};
/** Help is a bracket at the side of the day, counted from the right. */
type Bracket = Item & {
  lane: number;
  /** Where its name has room, and how many brackets it has to clear. */
  label?: { at: number; clears: number };
};

const MIDNIGHT = 24 * 60;
/** Below this a block has no room for its name. */
const SHORTEST = 30;
/** The height of the name of a bracket. */
const LABEL = 18;
/** From three things side by side, what the person goes to is wider than what is only open to them. */
const GOING_WEIGHT = 2;

const meet = (a: Item, b: Item) => a.start < b.end && b.start < a.end;
const isGoing = ({ sessions }: Item) => sessions[0]!.going;

/** Something to drop in to, which the person does not go to. */
export const isOpenHelp = ({ kind, going }: Session) => kind === "help" && !going;

/** What has hours in this day, also when it began the day before. */
export const during = (sessions: Session[], day: Date) =>
  sessions.filter(
    (session) =>
      hasHours(session) &&
      startOf(session) < addDays(day, 1) &&
      (endOf(session) > day || startOf(session) >= day),
  );

function toItem(sessions: Session[], day: Date): Item {
  const first = sessions[0]!;
  const start = Math.max(0, Math.min(minutesOn(day, startOf(first)), MIDNIGHT - SHORTEST));
  const end = Math.min(MIDNIGHT, Math.max(minutesOn(day, endOf(first)), start + SHORTEST));
  return { sessions, start, end };
}

/** Splits items into runs that touch, so that a busy evening does not narrow the morning. */
function runsOf<T extends Item>(items: T[]) {
  const runs: T[][] = [];
  let end = -1;
  for (const item of [...items].sort((a, b) => a.start - b.start)) {
    if (item.start >= end) runs.push([]);
    runs.at(-1)!.push(item);
    end = Math.max(end, item.end);
  }
  return runs;
}

const joined = (run: Item[]): Item => ({
  sessions: run.flatMap(({ sessions }) => sessions),
  start: run[0]!.start,
  end: Math.max(...run.map(({ end }) => end)),
});

/** Help of a course that overlaps is one thing to drop in to. Its parts are told apart once the course is open. */
export const foldHelp = (help: Session[], day: Date, host?: number): Item[] =>
  groupBy(help, (session) => String(belongsTo(session))).flatMap((ofCourse) => {
    const items = groupBy(ofCourse, ({ start, end }) => `${start}/${end}`).map((same) =>
      toItem(same, day),
    );
    return isHeldBy(ofCourse[0]!, host) ? items : runsOf(items).map(joined);
  });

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

function inLanes<T extends Item>(items: T[], lanes: T[][] = []) {
  for (const item of items) lanes[firstFree(lanes, item)]!.push(item);
  return lanes;
}

/** Shares the width of a run: first what the person goes to, then what is open, and in the last lane whatever is left. */
function placeRun(run: Item[], most: number, host?: number): Omit<Block, "lanes">[] {
  const isOfHost = ({ sessions }: Item) => isHeldBy(sessions[0]!, host);
  const inOrder = [...run].sort(
    (a, b) => Number(isOfHost(b)) - Number(isOfHost(a)) || a.start - b.start || b.end - a.end,
  );
  const lanes: Omit<Block, "left" | "width" | "lanes">[][] = inLanes(inOrder.filter(isGoing));
  const last = Math.max(most - 1, lanes.length);
  inLanes(
    inOrder.filter((item) => !isGoing(item)),
    lanes,
  );
  if (lanes.length > last + 1) {
    const rest = runsOf(lanes.splice(last).flat());
    lanes.push(rest.map((items) => (items[1] ? { ...joined(items), isMore: true } : items[0]!)));
  }

  const weights = lanes.map((lane) => (lanes.length > 2 && lane.some(isGoing) ? GOING_WEIGHT : 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const share = (from: number, to: number) =>
    weights.slice(from, to).reduce((sum, weight) => sum + weight, 0) / total;

  return lanes.flatMap((lane, i) =>
    lane.map((item) => {
      let next = i + 1;
      while (next < lanes.length && !lanes[next]!.some((other) => meet(other, item))) next++;
      return { ...item, left: share(0, i), width: share(i, next) };
    }),
  );
}

/** Writes the name of each bracket at the first height where nothing else is. */
function labelBrackets(brackets: Bracket[], blocks: Item[]) {
  const taken: Item[] = [...blocks];
  return brackets.map((bracket) => {
    const label: Item = { sessions: [], start: bracket.start, end: bracket.start + LABEL };
    let inWay: Item | undefined;
    while ((inWay = taken.find((other) => meet(other, label)))) {
      label.start = inWay.end;
      label.end = inWay.end + LABEL;
    }
    if (label.end > bracket.end) return bracket;
    taken.push(label);
    const beside = brackets.filter((other) => meet(other, label)).map(({ lane }) => lane + 1);
    return {
      ...bracket,
      label: { at: label.start - bracket.start, clears: Math.max(...beside) - bracket.lane },
    };
  });
}

type Options = {
  /** How many things can be side by side. */
  most: number;
  /** The course or club that is open. */
  host?: number;
  /** The key of what is open. Help is a block then, like anything else. */
  selected?: string;
};

/** Where everything with hours goes in the column of `day`, which starts at midnight. */
export function layoutDay(sessions: Session[], day: Date, { most, host, selected }: Options) {
  const today = during(sessions, day);
  const isBracket = (session: Session) => isOpenHelp(session) && keyOf(session) !== selected;

  const inOrder = foldHelp(today.filter(isBracket), day, host).sort((a, b) => a.start - b.start);
  const brackets = inLanes(inOrder)
    .flatMap((items, lane) => items.map((item): Bracket => ({ ...item, lane })))
    .sort((a, b) => a.start - b.start);

  const items = groupBy(
    ownFirst(today.filter((session) => !isBracket(session))),
    foldKey,
  ).map((same) => toItem(same, day));
  const blocks = runsOf(items).flatMap((run) => {
    // Blocks side by side keep the same distance from the brackets, or they would not line up.
    const beside = brackets.filter((bracket) => run.some((item) => meet(item, bracket)));
    const lanes = Math.max(0, ...beside.map(({ lane }) => lane + 1));
    return placeRun(run, most, host).map((block): Block => ({ ...block, lanes }));
  });
  return {
    blocks: blocks.sort((a, b) => a.start - b.start || a.left - b.left),
    brackets: labelBrackets(brackets, items),
  };
}

const WEEK = 7 * MIDNIGHT * 60_000;

/** What has no hours, for the row above them. A sale that runs for weeks is only there for those who go. */
export const allDayOn = (sessions: Session[], day: Date) =>
  sessions.filter((session) => {
    const [start, end] = [startOf(session), endOf(session)];
    return (
      !hasHours(session) &&
      (session.going || end.getTime() - start.getTime() <= WEEK) &&
      start < addDays(day, 1) &&
      (end > day || start.getTime() === day.getTime())
    );
  });

/** What a month lists under a day: what goes on all day, then what starts then. */
export const sessionsOn = (sessions: Session[], day: Date) => [
  ...allDayOn(sessions, day),
  ...sessions.filter((s) => hasHours(s) && dayKey(startOf(s)) === dayKey(day)),
];
