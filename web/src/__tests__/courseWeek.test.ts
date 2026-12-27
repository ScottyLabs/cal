import { expect, it, vi } from "vitest";
import { helpOnDays } from "../app/utils/courseWeek";
import { formatMinutes } from "../app/utils/dateService";
import { inLanes } from "../app/utils/lanes";
import type { HelpHours } from "../app/utils/types";

vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));

const help = (days: HelpHours["days"], start: string, end: string): HelpHours => ({
  title: "Office hours",
  days,
  start,
  end,
  timezone: "America/New_York",
  location: "GHC 4301",
  dates: days.map((day) => ({ event_id: Number(start.slice(0, 2)), day })),
});

it("puts help that follows or overlaps together, also after midnight", () => {
  expect(
    helpOnDays([
      help(["MO", "SU"], "17:00", "18:00"),
      help(["MO"], "18:00", "20:00"),
      help(["MO"], "17:30", "19:00"),
      help(["MO"], "22:00", "01:00"),
    ]),
  ).toEqual([
    { day: "SU", start: 1020, end: 1080, date: { event_id: 17, day: "SU" } },
    { day: "MO", start: 1020, end: 1200, date: { event_id: 17, day: "MO" } },
    { day: "MO", start: 1320, end: 1500, date: { event_id: 22, day: "MO" } },
  ]);
});

it.each([
  [540, 590, "9 - 9:50 AM"],
  [660, 740, "11 AM - 12:20 PM"],
  [1320, 1500, "10 PM - 1 AM"],
])("writes minutes %i to %i as %s", (start, end, text) => {
  expect(formatMinutes(start, end)).toBe(text);
});

it("puts only what is on at the same time side by side", () => {
  const at = (start: number, end: number) => ({ start, end });
  const placed = inLanes([at(60, 120), at(0, 90), at(90, 150), at(200, 210)]);
  expect(placed.map(({ item, lane, lanes }) => [item.start, lane, lanes])).toEqual([
    [0, 0, 2],
    [60, 1, 2],
    [90, 0, 2],
    [200, 0, 1],
  ]);
});
