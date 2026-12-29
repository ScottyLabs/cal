import { expect, it } from "vitest";
import {
  bestTimes,
  dayName,
  howOf,
  blocksOn,
  type Busy,
  isBusyIn,
  mark,
  paint,
  wholeOf,
  type Person,
  type PlanWhen,
  type Span,
  timeIn,
  whoIsMissing,
} from "../app/utils/plan";

const [TUE, WED] = ["2027-01-19", "2027-01-20"];
const when: PlanWhen = {
  minutes: 60,
  first_day: TUE,
  last_day: WED,
  day_start: 9 * 60,
  day_end: 13 * 60,
};
const BEFORE = { day: "2027-01-01", from: 0 };

/** Named A, B and C, with the hours in which each is busy. */
const people = (...busy: Busy[]) =>
  busy.map((of, id): Person => ({
    id,
    name: "ABC"[id]!,
    is_you: false,
    busy: Object.fromEntries(
      Object.entries(of).map(([day, spans]) => [day, spans.map(([a, b]) => [a * 60, b * 60])]),
    ),
    has_classes: true,
    asked: { [TUE]: [0, 24 * 60], [WED]: [0, 24 * 60] },
  }));
const said = (found: ReturnType<typeof bestTimes>) =>
  found.map(
    ({ day, from, missing }) =>
      `${day.slice(-2)} ${from / 60} ${missing.map(({ name }) => name).join("")}`,
  );

it("is one block as long as the same people are free", () => {
  const all = people(
    { [TUE]: [[10, 11]] },
    { [TUE]: [[11, 12]] },
    {
      [TUE]: [
        [10, 11],
        [11, 12],
      ],
    },
  );
  const found = blocksOn(TUE, all, when);
  expect(found.map(({ from, to, free }) => [from / 60, to / 60, free.length])).toEqual([
    [9, 10, 3],
    // As many are free, but not the same ones.
    [10, 11, 1],
    [11, 12, 1],
    [12, 13, 3],
  ]);
  expect(blocksOn(WED, all, when)).toHaveLength(1);
});

it("suggests times with everyone, then with the fewest missing, and the soonest first", () => {
  const all = people({ [TUE]: [[9, 12]] }, { [WED]: [[9, 13]] }, { [WED]: [[9, 11]] });
  expect(said(bestTimes(all, when, BEFORE))).toEqual(["19 12 ", "19 9 A", "20 11 B"]);
  // What has passed is no suggestion.
  expect(said(bestTimes(all, when, { day: TUE, from: 12 * 60 }))[0]).toBe("20 11 B");
});

it("suggests nothing at night unless someone asks about the night", () => {
  const all = people({}, {});
  const from = (day_start: number, day_end: number) =>
    bestTimes(all, { ...when, day_start: day_start * 60, day_end: day_end * 60 }, BEFORE)[0]!.from;
  expect(from(0, 24) / 60).toBe(8);
  expect(from(6, 12) / 60).toBe(6);
});

it("suggests nothing that suits nobody", () => {
  const all = people({ [TUE]: [[9, 13]] }, { [WED]: [[9, 13]] });
  expect(bestTimes(all, when, BEFORE)).toEqual([]);
});

it("takes nobody for free at a time that they did not answer about", () => {
  const [a, b] = people({}, {});
  const asked = { [TUE]: [9 * 60, 11 * 60] as [number, number] };
  const all = [a!, { ...b!, asked }];
  expect(blocksOn(TUE, all, when).map(({ to, free }) => [to / 60, free.length])).toEqual([
    [11, 2],
    [13, 1],
  ]);
  expect(said(bestTimes(all, when, BEFORE))).toEqual(["19 9 "]);
});

it("is every week on the day that suits the most, and says so once", () => {
  const repeats = { frequency: "WEEKLY", count: null, until: "2027-05-01T03:59:59Z" } as const;
  const weekly = { ...when, repeats: { ...repeats, interval: 1 } };
  const long = { ...weekly, last_day: "2027-01-27" };
  const asked = Object.fromEntries(
    [TUE, WED, "2027-01-26", "2027-01-27"].map((day): [string, Span] => [day, [0, 24 * 60]]),
  );
  const all = people({}, {}).map((person) => ({ ...person, asked }));
  expect(said(bestTimes(all, long, BEFORE))).toEqual(["19 9 ", "20 9 "]);
  // Every other Tuesday is another one a week later.
  const other = { ...long, repeats: { ...repeats, interval: 2 } };
  expect(said(bestTimes(all, other, BEFORE))).toHaveLength(4);

  expect([when, weekly, long].map((one) => dayName(TUE, one))).toEqual([
    "Tue, Jan 19",
    "Tuesdays",
    "Tuesdays from Jan 19",
  ]);
  expect(howOf({ ...other, minutes: 75 }, "America/New_York")).toBe(
    "1 hour 15 min, every two weeks until Apr 30",
  );
});

it("keeps the event in the block that was pointed at, where it fits", () => {
  const block = { day: TUE, from: 10 * 60, to: 12 * 60 };
  expect(timeIn(block, 11 * 60 + 50, when).from).toBe(11 * 60);
  expect(timeIn({ ...block, to: 10.5 * 60 }, 620, when).from).toBe(10 * 60);
  expect(timeIn({ ...block, from: 12.5 * 60, to: 13 * 60 }, 770, when).from).toBe(12 * 60);
});

it("marks hours and takes marks away, in several days at once", () => {
  const marked = paint(paint({}, [TUE, WED], [540, 600], true), [TUE], [600, 660], true);
  expect(marked).toEqual({ [TUE]: [[540, 660]], [WED]: [[540, 600]] });
  expect(paint(marked, [TUE], [570, 600], false)[TUE]).toEqual([
    [540, 570],
    [600, 660],
  ]);
});

it("names who is missing, and only the first of many", () => {
  const [a, b, c] = people({}, {}, {});
  expect(whoIsMissing([a!, { ...b!, is_you: true }])).toBe("Without A and you");
  expect(whoIsMissing([a!, b!, c!, c!])).toBe("Without A, B and 2 more");
});

it("frees a class that someone would skip, without marking it a second time", () => {
  // Until 10:50, which is told as 11.
  const own = { taken: { [TUE]: [{ start: 585, end: 660, title: "15-122" }] }, when };
  const none = { busy: {}, skips: {} };
  const change = (marks: typeof none, span: [number, number], isBusy: boolean) =>
    mark(marks, own, { days: [TUE], span, isBusy });
  const isBusy = (marks: typeof none, from: number) =>
    isBusyIn(marks, own.taken, TUE, [from, from + 30]);

  expect(wholeOf(own.taken, TUE, [600, 630])).toEqual([585, 660]);
  const skipped = change(none, [585, 660], false);
  expect([570, 600, 630].map((from) => isBusy(skipped, from))).toEqual([false, false, false]);
  // Dragged over the class and what is after it.
  const dragged = change(skipped, [600, 690], true);
  expect(dragged.busy).toEqual({ [TUE]: [[660, 690]] });
  expect([570, 600, 630, 660].map((from) => isBusy(dragged, from))).toEqual([
    false,
    true,
    true,
    true,
  ]);
});
