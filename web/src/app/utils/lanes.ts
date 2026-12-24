/** A time of a day, in minutes after midnight. */
export type Span = { start: number; end: number };

export const meet = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

type Placed<T> = { item: T; lane: number; lanes: number };

/** Puts what is on at the same time side by side: each has its lane, and the number of lanes that share the width. */
export function inLanes<T extends Span>(items: T[]): Placed<T>[] {
  const placed: Placed<T>[] = [];
  let cluster: Placed<T>[] = [];
  for (const item of [...items].sort((a, b) => a.start - b.start || b.end - a.end)) {
    if (!cluster.some((other) => meet(other.item, item))) cluster = [];
    const taken = new Set(
      cluster.filter((other) => meet(other.item, item)).map(({ lane }) => lane),
    );
    let lane = 0;
    while (taken.has(lane)) lane++;
    const added = { item, lane, lanes: 1 };
    placed.push(added);
    cluster.push(added);
    const lanes = Math.max(...cluster.map((other) => other.lane)) + 1;
    for (const other of cluster) other.lanes = lanes;
  }
  return placed;
}

/** What touches or overlaps, as one. */
export function merged(spans: Span[]): Span[] {
  const all: Span[] = [];
  for (const { start, end } of [...spans].sort((a, b) => a.start - b.start)) {
    const last = all.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else all.push({ start, end });
  }
  return all;
}
