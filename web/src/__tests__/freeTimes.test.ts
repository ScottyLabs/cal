import { expect, it } from "vitest";
import { bestTimes, freeAt } from "@components/event/freeTimes";
import type { Session } from "../app/utils/session";

const WEEK = "2027-01-31";
/** Everyone is free, but for these: [day, from hour, to hour, how many are left]. */
const times = (...busy: [number, number, number, number][]) => {
  const free = Array.from({ length: 7 }, () => new Array<number>(96).fill(50));
  for (const [day, from, to, left] of busy) free[day]!.fill(left, from * 4, to * 4);
  return { host: 1, start: WEEK, followers: 50, busy: free, free };
};
const at = (day: number, hour: number) => new Date(2027, 0, 31 + day, hour);
const starts = (found: { start: Date }[]) =>
  found.map(({ start }) => `${start.getDay()} ${start.getHours()}`);
const NOW = at(2, 10);

it("knows how many are free from a moment on, and nothing of another week", () => {
  expect(freeAt(times([4, 18, 19, 40]), at(4, 18))).toBe(40);
  expect(freeAt(times(), at(9, 18))).toBeUndefined();
  expect(freeAt(times(), at(-1, 18))).toBeUndefined();
});

it("suggests the three best days that are left, around six", () => {
  expect(starts(bestTimes(times(), 60, [], NOW))).toEqual(["3 18", "4 18", "6 18"]);
  // Ten people more are worth an hour.
  const [first] = bestTimes(times([3, 17.25, 19.5, 40]), 60, [], NOW);
  expect(first).toMatchObject({ start: at(3, 17), end: at(3, 18), count: 50 });
  expect(starts(bestTimes(times([3, 17.25, 23, 50]), 60, [], NOW))[0]).toBe("3 18");
  expect(starts(bestTimes(times([6, 0, 24, 20], [4, 0, 24, 30]), 60, [], NOW))).toEqual([
    "3 18",
    "4 18",
    "5 17",
  ]);
});

it("leaves out when the person who hosts is busy", () => {
  const all = [3, 4, 5, 6].map(
    (day) =>
      ({
        going: true,
        all_day: false,
        start: at(day, 11).toISOString(),
        end: at(day, day === 6 ? 13 : 23).toISOString(),
      }) as Session,
  );
  expect(starts(bestTimes(times(), 60, all, NOW))).toEqual(["6 18"]);
});
