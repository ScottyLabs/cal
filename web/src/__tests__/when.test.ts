import { describe, it, expect } from "vitest";
import type { EventType } from "../app/types/EventType";
import {
  endsBeforeStart,
  moveEndDate,
  moveEndTime,
  moveStart,
  setAllDay,
  toInstants,
  type When,
  whenBetween,
  whenOf,
} from "../app/utils/when";

const NY = "America/New_York";
const evening: When = {
  allDay: false,
  startDate: "2027-01-14",
  startTime: "21:00",
  endDate: "2027-01-14",
  endTime: "22:00",
  minutes: 60,
  endDateChosen: false,
};
const end = ({ endDate, endTime }: When) => `${endDate} ${endTime}`;

describe("When", () => {
  it("moves the end with the start, across midnight too", () => {
    expect(end(moveStart(evening, { startDate: "2027-01-21" }))).toBe("2027-01-21 22:00");
    expect(end(moveStart(evening, { startTime: "23:30" }))).toBe("2027-01-15 00:30");
  });

  it("keeps the length while the start is being typed", () => {
    const typing = moveStart(evening, { startTime: "" });
    expect(end(moveStart(typing, { startTime: "18:00" }))).toBe("2027-01-14 19:00");
  });

  it("takes an early end time as the next morning", () => {
    const late = moveEndTime(evening, "01:00");
    expect(end(late)).toBe("2027-01-15 01:00");
    expect(end(moveEndTime(late, "23:00"))).toBe("2027-01-14 23:00");
  });

  it("does not turn a mistake into a day-long event", () => {
    const wrong = moveEndTime({ ...evening, startTime: "18:00" }, "17:00");
    expect(end(wrong)).toBe("2027-01-14 17:00");
    expect(endsBeforeStart(wrong)).toBe(true);
  });

  it("keeps an end date that was chosen", () => {
    const hackathon = moveEndDate(evening, "2027-01-15");
    expect(end(moveEndTime(hackathon, "21:30"))).toBe("2027-01-15 21:30");
  });

  it("takes what was drawn on the week as it is there, whatever the clock here says", () => {
    const [from, to] = [new Date("2027-01-15T03:30:00Z"), new Date("2027-01-15T05:15:00Z")];
    expect(whenBetween(from, to, NY)).toMatchObject({
      startDate: "2027-01-14",
      startTime: "22:30",
      endDate: "2027-01-15",
      endTime: "00:15",
      minutes: 105,
      endDateChosen: false,
    });
  });

  it("sends all-day events as whole days in the event's timezone, and reads them back", () => {
    const camp = moveEndDate(setAllDay(evening, true), "2027-01-15");
    const instants = toInstants(camp, NY);
    expect(instants).toEqual({
      start_datetime: "2027-01-14T05:00:00.000Z",
      end_datetime: "2027-01-16T05:00:00.000Z",
    });
    expect(whenOf({ ...instants, is_all_day: true } as EventType, NY)).toMatchObject({
      allDay: true,
      startDate: "2027-01-14",
      endDate: "2027-01-15",
    });
  });
});
