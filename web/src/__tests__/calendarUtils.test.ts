import { describe, expect, it } from "vitest";
import {
  colorsByDay,
  eventsBetween,
  formatBlockHours,
  formatStart,
  nextEvent,
  periodTitle,
} from "~/app/utils/calendarUtils";

const at = (day: number, hour = 0) => new Date(2027, 0, day, hour);
const event = (title: string, start: Date | string, end: Date | string, color?: string) => ({
  title,
  start,
  end,
  extendedProps: { color },
});

describe("periodTitle", () => {
  it.each([
    [at(3), at(10), "January 2027"],
    [new Date(2027, 0, 1), new Date(2027, 1, 1), "January 2027"],
    [at(31), new Date(2027, 1, 7), "Jan - Feb 2027"],
    [new Date(2026, 11, 27), at(3), "Dec 2026 - Jan 2027"],
  ])("from %s", (start, end, title) => expect(periodTitle(start, end)).toBe(title));
});

describe("eventsBetween", () => {
  const titles = (events: ReturnType<typeof event>[]) =>
    eventsBetween(events, at(10), at(17)).map(({ title }) => title);

  it("includes events that overlap the range or have no length, and leaves out its end", () => {
    expect(
      titles([
        event("ends as it starts", at(9, 22), at(10)),
        event("runs into it", at(9, 22), at(10, 1)),
        event("no length", at(10), at(10)),
        event("starts as it ends", at(17), at(17, 1)),
      ]),
    ).toEqual(["runs into it", "no length"]);
  });

  it("reads Google's all-day dates in the viewer's zone", () => {
    expect(
      titles([
        event("first day", "2027-01-10", "2027-01-11"),
        event("day after", "2027-01-17", "2027-01-18"),
      ]),
    ).toEqual(["first day"]);
  });
});

it("finds the next event whatever the order", () => {
  const events = [
    event("later", at(20), at(20, 1)),
    event("past", at(1), at(1, 1)),
    event("next", at(12), at(12, 1)),
  ];
  expect(nextEvent(events, at(10))?.title).toBe("next");
  expect(nextEvent(events, at(21))).toBeUndefined();
});

it("gives each day of an event its color once", () => {
  const days = colorsByDay([
    event("class", at(11, 9), at(11, 10), "red"),
    event("same org", at(11, 12), at(11, 13), "red"),
    event("two days", "2027-01-11", "2027-01-13", "blue"),
  ]);
  expect([...days.get(at(11).toDateString())!]).toEqual(["red", "blue"]);
  expect([...days.get(at(12).toDateString())!]).toEqual(["blue"]);
  expect(days.has(at(13).toDateString())).toBe(false);
});

it("writes times like the rest of the app", () => {
  expect(formatBlockHours(at(1, 18), at(1, 19))).toBe("6:00 - 7:00 PM");
  expect(formatBlockHours(at(1, 11), at(1, 12))).toBe("11:00 AM - 12:00 PM");
  expect(formatBlockHours(at(1, 13), at(1, 13))).toBe("1:00 PM");
  expect(formatStart(at(1, 9))).toBe("9 AM");
  expect(formatStart(new Date(2027, 0, 1, 18, 30))).toBe("6:30 PM");
});
