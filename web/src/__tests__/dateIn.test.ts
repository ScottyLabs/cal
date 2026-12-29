import { expect, it } from "vitest";
import { dateIn } from "../app/utils/dateIn";
import { dayKey } from "../app/utils/days";

// A Monday.
const NOW = new Date(2027, 0, 25, 21);

it.each([
  ["Tonight", "2027-01-25"],
  ["tomorrow", "2027-01-26"],
  ["saturday", "2027-01-30"],
  ["this Fri", "2027-01-29"],
  ["monday", "2027-01-25"],
  ["oct 14", "2027-10-14"],
  ["October 14th, 2026", "2026-10-14"],
  ["14 october", "2027-10-14"],
  ["2/14", "2027-02-14"],
  ["2/14/28", "2028-02-14"],
  ["the 28th", "2027-01-28"],
  ["the 5th", "2027-02-05"],
  ["jan 20", "2027-01-20"],
])("reads %s", (text, day) => {
  expect(dayKey(dateIn(text, NOW)!)).toBe(day);
});

it.each(["", "sa", "oct", "feb 30", "13/1", "friday chess", "15-122", "may 100", "constructor"])(
  "takes %o for no date",
  (text) => {
    expect(dateIn(text, NOW)).toBeUndefined();
  },
);
