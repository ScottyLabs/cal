import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  choose,
  datesOf,
  describeRepeat,
  fromRule,
  follow,
  moveDays,
  noRepeat,
  presetName,
  type RecurrenceRule,
  type Repeat,
  semesterEnd,
  toRule,
} from "../app/utils/recurrence";

const NY = "America/New_York";
const THURSDAY = "2027-01-14";
const rule = (fields: Partial<RecurrenceRule>): RecurrenceRule => ({
  frequency: "WEEKLY",
  interval: 1,
  count: null,
  until: "2027-05-01T03:59:59.000Z",
  by_day: null,
  by_month: null,
  by_month_day: null,
  ...fields,
});

describe("Repeats", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-23T12:00:00Z") }));
  afterEach(() => vi.useRealTimers());

  // Last days of classes from https://www.cmu.edu/hub/calendar/
  it.each([
    ["2026-12-04", "2026-12-04"],
    ["2026-12-05", "2027-04-30"],
    ["2027-06-01", "2027-08-06"],
  ])("ends with the semester: %s", (date, end) => {
    expect(semesterEnd(date)).toBe(end);
  });

  it("ends every week with the semester by default", () => {
    const weekly = choose(noRepeat(THURSDAY), "weekly", THURSDAY);
    expect(describeRepeat(weekly, THURSDAY)).toBe("Every Thursday until Apr 30");
    expect(toRule(weekly, THURSDAY, NY)).toEqual(rule({ by_day: ["TH"] }));
  });

  it("names the week of the month, and calls a fifth one the last", () => {
    expect(presetName("monthly", THURSDAY)).toBe("Every month on the second Thursday");
    expect(presetName("monthly", "2027-01-29")).toBe("Every month on the last Friday");
    const monthly = choose(noRepeat("2027-01-29"), "monthly", "2027-01-29");
    expect(toRule(monthly, "2027-01-29", NY).by_day).toEqual(["-1FR"]);
  });

  // As the API reckons them, or the form names a break that no date is in.
  it.each([
    ["biweekly", {}, ["01-14", "01-28", "02-11", "02-25"]],
    ["monthly", {}, ["01-14", "02-11", "03-11", "04-08"]],
    ["custom", { days: [2, 4], interval: 2 }, ["01-14", "01-26", "01-28", "02-09"]],
    ["custom", { frequency: "DAILY", interval: 3 }, ["01-14", "01-17", "01-20", "01-23"]],
  ] as const)("knows the dates of a pattern: %s %o", (choice, custom, dates) => {
    const start = choose(noRepeat(THURSDAY), choice, THURSDAY);
    const repeat = { ...start, custom: { ...start.custom, ...custom } } as Repeat;
    expect(datesOf(repeat, THURSDAY).slice(0, 4)).toEqual(dates.map((day) => `2027-${day}`));
  });

  it("describes a custom pattern", () => {
    const custom = choose(noRepeat(THURSDAY), "custom", THURSDAY);
    custom.custom = { ...custom.custom, interval: 2, days: [4, 2] };
    expect(describeRepeat({ ...custom, ends: "after", count: 6 }, THURSDAY)).toBe(
      "Every two weeks on Tuesday and Thursday, 6 times",
    );
  });

  it("moves the days with the first date, like the API", () => {
    const repeat: Repeat = { ...noRepeat(THURSDAY), choice: "custom" };
    repeat.custom = { ...repeat.custom, days: [2, 4] };
    expect(moveDays(repeat, THURSDAY, "2027-01-15").custom.days).toEqual([3, 5]);
    expect(moveDays(repeat, THURSDAY, "2027-01-19").custom.days).toEqual([2, 4]);
  });

  // As in test_the_last_day_of_a_series_that_moves of the API.
  it.each([
    ["2027-02-05", "2027-01-15", "2027-02-05"],
    ["2027-02-04", "2027-01-15", "2027-02-05"],
    ["2027-02-10", "2027-01-13", "2027-02-09"],
    ["2027-02-10", "2027-01-21", "2027-02-10"],
  ])("ends on %s, and when it moves to %s on %s", (until, to, then) => {
    const repeat: Repeat = { ...noRepeat(THURSDAY), choice: "weekly", until };
    expect(follow(repeat, THURSDAY, to).until).toBe(then);
  });

  it.each<[string, Partial<RecurrenceRule>, Repeat["choice"], string]>([
    ["weekly without its day", {}, "weekly", "Every Thursday until Apr 30"],
    [
      "biweekly",
      { interval: 2, by_day: ["TH"] },
      "biweekly",
      "Every two weeks on Thursday until Apr 30",
    ],
    // SOC sections start on the first day of the semester, which need not be a class day.
    ["other days than the first date", { by_day: ["MO"] }, "custom", "Every Monday until Apr 30"],
    [
      "monthly",
      { frequency: "MONTHLY", by_day: ["2TH"] },
      "monthly",
      "Every month on the second Thursday until Apr 30",
    ],
    [
      "monthly by date",
      { frequency: "MONTHLY", by_month_day: 14 },
      "custom",
      "Every month on day 14 until Apr 30",
    ],
    [
      "a number of times",
      { by_day: ["TH"], count: 3, until: null },
      "custom",
      "Every Thursday, 3 times",
    ],
  ])("shows a rule from the API: %s", (_, fields, choice, words) => {
    const repeat = fromRule(rule(fields), THURSDAY, NY)!;
    expect(repeat.choice).toBe(choice);
    expect(describeRepeat(repeat, THURSDAY)).toBe(words);
  });

  it.each<Partial<RecurrenceRule>>([
    { frequency: "MONTHLY", by_day: ["1TH", "3TH"] },
    { frequency: "MONTHLY", by_day: ["TH"] },
    { frequency: "DAILY", by_day: ["MO", "TU"] },
  ])("does not pretend to show %o", (fields) => {
    expect(fromRule(rule(fields), THURSDAY, NY)).toBeNull();
  });
});
