import { formatDay, formatMonthDay } from "./calendarUtils";
import { campusNow } from "./clock";
import { addDays, dayKey, DAYS, fromKey } from "./days";
import {
  datesOf,
  describeRepeat,
  fromOpenRule,
  type OpenRule,
  type Repeat,
  startingOn,
} from "./recurrence";

/** In minutes from midnight, on the clock of the plan. */
export type Span = [from: number, to: number];
/** By day, YYYY-MM-DD. */
export type Busy = Record<string, Span[]>;
export type Taken = { start: number; end: number; title: string };
/** What someone goes to, by day. */
export type MyDays = Record<string, Taken[]>;

/** The days and hours that are asked about, how long the event is and how it repeats. */
export type PlanWhen = {
  minutes: number;
  repeats?: OpenRule | null;
  first_day: string;
  last_day: string;
  day_start: number;
  day_end: number;
};

/** Someone who answered. */
export type Person = {
  id: number;
  name: string;
  is_you: boolean;
  busy: Busy;
  has_classes: boolean;
  /** The days and hours they answered about. Of any other time nobody knows whether they are free. */
  asked: Record<string, Span>;
};

const HOUR = 60;
const MIDNIGHT = 24 * HOUR;
const HALF = 30;
const QUARTER = 15;
const MOST_DAYS = 14;

/** One hour, in the five days from tomorrow on. */
export function newWhen(): PlanWhen {
  const tomorrow = addDays(campusNow(), 1);
  return {
    minutes: HOUR,
    first_day: dayKey(tomorrow),
    last_day: dayKey(addDays(tomorrow, 4)),
    day_start: 9 * HOUR,
    day_end: 22 * HOUR,
  };
}

const daysApart = (first: string, last: string) =>
  Math.round((fromKey(last).getTime() - fromKey(first).getTime()) / (MIDNIGHT * 60_000));

export const daysOf = ({ first_day: first, last_day: last }: PlanWhen) =>
  Array.from({ length: Math.max(0, daysApart(first, last) + 1) }, (_, i) =>
    dayKey(addDays(fromKey(first), i)),
  );

/** What has to change before people can be asked. */
export function whenProblem(when: PlanWhen) {
  const { first_day: first, last_day: last, day_start: start, day_end: end, minutes } = when;
  if (!first || !last) return "Enter a first and last day.";
  if (last < first) return "The last day can't be before the first.";
  if (last < dayKey(campusNow())) return "These days have passed.";
  if (daysApart(first, last) >= MOST_DAYS) return `Choose ${MOST_DAYS} days at most.`;
  if (end <= start) return "The end must be after the start.";
  if (end - start < minutes) return "The event is too long for these hours.";
}

/** Another first day moves the last one along. */
export const moveFirst = (when: PlanWhen, first: string): PlanWhen => ({
  ...when,
  first_day: first,
  ...(first && when.first_day && when.last_day >= when.first_day
    ? { last_day: dayKey(addDays(fromKey(first), daysApart(when.first_day, when.last_day))) }
    : {}),
});

/** "1 hour 30 min" */
export function lengthOf(minutes: number) {
  const [hours, rest] = [Math.floor(minutes / HOUR), minutes % HOUR];
  return [hours && `${hours} hour${hours === 1 ? "" : "s"}`, rest && `${rest} min`]
    .filter(Boolean)
    .join(" ");
}

/** "1 hour, every week until Apr 30" */
export function howOf({ minutes, repeats, last_day: last }: PlanWhen, timeZone: string) {
  if (!repeats) return lengthOf(minutes);
  const how = describeRepeat(fromOpenRule(repeats, last, timeZone), last, true);
  return `${lengthOf(minutes)}, ${how[0]!.toLowerCase()}${how.slice(1)}`;
}

/** Each day that is asked about is then every one with its name. */
export const isWeekly = ({ repeats }: PlanWhen) => repeats?.frequency === "WEEKLY";

/** All dates of the event, for each day that can be its first one. */
export const seriesFrom = (repeat: Repeat, when: PlanWhen) =>
  daysOf(when).map((day) => datesOf(startingOn(repeat, day, when.last_day), day));

const weekdayOf = (day: string) => DAYS[fromKey(day).getDay()]!;

/** "Thu, Jan 14", or "Thursdays" when it is every one of them. In more than a week there are two. */
export function dayName(day: string, when: PlanWhen) {
  if (!isWeekly(when)) return formatDay(fromKey(day));
  const isLong = daysOf(when).length > 7;
  return `${weekdayOf(day)}s${isLong ? ` from ${formatMonthDay(fromKey(day))}` : ""}`;
}

/** "January 19 - 23" */
export const rangeOf = ({
  first_day: first,
  last_day: last,
}: Pick<PlanWhen, "first_day" | "last_day">) =>
  new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric" })
    .formatRange(fromKey(first), fromKey(last))
    .replaceAll(/\s*\u2013\s*/gu, " - ");

// ---- What someone marks

function add(spans: Span[], [from, to]: Span): Span[] {
  const apart = spans.filter(([a, b]) => b < from || a > to);
  const touching = spans.filter((span) => !apart.includes(span)).flat();
  const all: Span = [Math.min(from, ...touching), Math.max(to, ...touching)];
  return [...apart, all].sort((a, b) => a[0] - b[0]);
}

const cut = (spans: Span[], [from, to]: Span): Span[] =>
  spans.flatMap(([a, b]): Span[] =>
    b <= from || a >= to
      ? [[a, b]]
      : [[a, from] as Span, [to, b] as Span].filter(([start, end]) => start < end),
  );

/** Marks these hours of these days, or takes the marks away. */
export const paint = (busy: Busy, days: string[], span: Span, isBusy: boolean): Busy => ({
  ...busy,
  ...Object.fromEntries(days.map((day) => [day, (isBusy ? add : cut)(busy[day] ?? [], span)])),
});

export const covers = (spans: Span[] | undefined, [from, to]: Span) =>
  !!spans?.some(([a, b]) => a <= from && b >= to);

/** What someone changes about their days: when they can't, besides what they go to, and what of that they would skip. */
export type Marks = { busy: Busy; skips: Busy };

const during = (taken: Taken[] = [], [from, to]: Span) =>
  taken.filter(({ start, end }) => start < to && end > from);

/** Whether they can't at some time in these hours. */
export const isBusyIn = ({ busy, skips }: Marks, taken: MyDays, day: string, span: Span) =>
  covers(busy[day], span) ||
  during(taken[day], span).some(
    ({ start, end }) => !covers(skips[day], [Math.max(start, span[0]), Math.min(end, span[1])]),
  );

/** From the first to the last minute of what they go to in these hours. */
export function wholeOf(taken: MyDays, day: string, [from, to]: Span): Span {
  const there = during(taken[day], [from, to]);
  return [
    Math.min(from, ...there.map(({ start }) => start)),
    Math.max(to, ...there.map(({ end }) => end)),
  ];
}

/** Says of these hours of these days that they can't, or that they can, also when that means to skip something. */
export function mark(
  marks: Marks,
  { taken, when }: { taken: MyDays; when: PlanWhen },
  { days, span, isBusy }: { days: string[]; span: Span; isBusy: boolean },
) {
  let { busy, skips } = marks;
  for (const day of days) {
    for (const cell of cellsOf(when)) {
      if (cell[0] >= span[1] || cell[1] <= span[0]) continue;
      const isTaken = during(taken[day], cell).length > 0;
      if (isTaken) skips = paint(skips, [day], cell, !isBusy);
      if (!isTaken || !isBusy) busy = paint(busy, [day], cell, isBusy);
    }
  }
  return { busy, skips };
}

/** The parts that a person can mark, half an hour each. */
export const cellsOf = ({ day_start: start, day_end: end }: PlanWhen) =>
  Array.from({ length: Math.ceil((end - start) / HALF) }, (_, i): Span => {
    const from = start + i * HALF;
    return [from, Math.min(end, from + HALF)];
  });

// ---- When everyone is free

export type Time = { day: string; from: number; to: number };
export type Block = Time & { free: Person[] };

/** Whether they answered about all of this time. */
export const hasAnswered = ({ asked }: Person, { day, from, to }: Time) => {
  const [first, last] = asked[day] ?? [0, 0];
  return first <= from && last >= to;
};

/** Those who said that they are free. */
export const freeAt = (people: Person[], time: Time) =>
  people.filter(
    (person) =>
      hasAnswered(person, time) &&
      !person.busy[time.day]?.some(([a, b]) => a < time.to && b > time.from),
  );

const same = (some: Person[], others: Person[]) =>
  some.length === others.length && some.every(({ id }, i) => others[i]!.id === id);

/** A day in parts, each with the same people free all through it. */
export function blocksOn(day: string, people: Person[], { day_start, day_end }: PlanWhen) {
  const edges = people
    .flatMap(({ busy, asked }) => [...(busy[day] ?? []), asked[day] ?? []])
    .flat();
  const inside = edges.filter((at) => at > day_start && at < day_end);
  const cuts = [...new Set([day_start, ...inside, day_end])].sort((a, b) => a - b);
  const blocks: Block[] = [];
  cuts.slice(1).forEach((to, i) => {
    const time = { day, from: cuts[i]!, to };
    const free = freeAt(people, time);
    const last = blocks.at(-1);
    if (last && same(last.free, free)) last.to = to;
    else blocks.push({ ...time, free });
  });
  return blocks;
}

type Best = Time & { missing: Person[] };

const SHOWN = 4;
/** Someone who asks about all hours of the day does not mean 3 AM. */
const [WAKING, SLEEPING] = [8 * HOUR, 23 * HOUR];

/** The times that suit the most people: with everyone, then with the fewest missing, and the soonest first. One for each stretch of time with the same people. `now`: the day and minute it is there. */
export function bestTimes(people: Person[], when: PlanWhen, now: Pick<Time, "day" | "from">) {
  const isAllDay = when.day_start === 0 && when.day_end === MIDNIGHT;
  const [first, last] = isAllDay ? [WAKING, SLEEPING] : [when.day_start, when.day_end];
  const days = daysOf(when).filter((day) => day >= now.day);
  const order = (a: Best, b: Best) =>
    a.missing.length - b.missing.length ||
    a.day.localeCompare(b.day) ||
    // At 9:15 only when it does not fit at 9:30.
    Number(a.from % HALF > 0) - Number(b.from % HALF > 0) ||
    a.from - b.from;

  const found = days.flatMap((day) => {
    const stretches: Best[][] = [];
    for (let from = first; from + when.minutes <= last; from += QUARTER) {
      if (day === now.day && from <= now.from) continue;
      const time = { day, from, to: from + when.minutes };
      const free = freeAt(people, time);
      if (free.length < 2) continue;
      const missing = people.filter((person) => !free.includes(person));
      const before = stretches.at(-1);
      const goesOn =
        before && before.at(-1)!.from === from - QUARTER && same(before[0]!.missing, missing);
      if (goesOn) before.push({ ...time, missing });
      else stretches.push([{ ...time, missing }]);
    }
    const picked: Best[] = [];
    for (const time of stretches.map((stretch) => stretch.sort(order)[0]!).sort(order)) {
      if (!picked.some(({ from, to }) => from < time.to && to > time.from)) picked.push(time);
    }
    // Something of every day, if there are enough of them.
    return picked.slice(0, Math.ceil(SHOWN / days.length));
  });
  // Every Thursday is the same from the next one on.
  const isEveryWeek = isWeekly(when) && when.repeats!.interval === 1;
  const isAnother = ({ day, from }: Best, i: number, all: Best[]) =>
    !isEveryWeek ||
    !all.slice(0, i).some((one) => one.from === from && weekdayOf(one.day) === weekdayOf(day));
  return found.sort(order).filter(isAnother).slice(0, SHOWN);
}

/** Where the event is when someone points at `at` in a block: all in it, if it is long enough. */
export function timeIn({ day, from, to }: Time, at: number, when: PlanWhen): Time {
  const { minutes, day_end: end } = when;
  const wanted = Math.max(from, Math.floor(at / HALF) * HALF);
  const latest = to - from >= minutes ? to - minutes : from;
  const start = Math.min(wanted, latest, end - minutes);
  return { day, from: start, to: start + minutes };
}

/** "Everyone is free", or "Without Cat Rivera, you and 2 more". */
export function whoIsMissing(missing: Person[]) {
  if (missing.length === 0) return "Everyone is free";
  const names = missing.map(({ name, is_you: isYou }) => (isYou ? "you" : name));
  if (names.length > 3)
    return `Without ${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  const last = names.pop()!;
  return `Without ${names.length > 0 ? `${names.join(", ")} and ${last}` : last}`;
}

/** How deep the ink is for so many people, in percent. All of it is only for everyone. */
export function depthOf(free: number, all: number, isAllPossible: boolean) {
  if (free === all) return 100;
  const most = isAllPossible ? 30 : 55;
  return Math.round(most * (free / Math.max(1, all - 1)) ** 1.8);
}
