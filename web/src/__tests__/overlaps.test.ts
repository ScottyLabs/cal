import { describe, expect, it } from "vitest";
import type { EventType } from "../app/types/EventType";
import { overlapsOf } from "../app/utils/overlaps";

// 6:30 - 7:30 PM in Pittsburgh.
const event = {
  id: 7,
  title: "Chess night",
  start_datetime: "2027-01-28T23:30:00+00:00",
  end_datetime: "2027-01-29T00:30:00+00:00",
  is_all_day: false,
} as EventType;

const busy = (
  title: string,
  start: string | Date,
  end: string | Date,
  org?: string,
  more = {},
) => ({
  title,
  start,
  end,
  extendedProps: { org, event_id: 1 },
  ...more,
});

describe("overlapsOf", () => {
  it("compares moments, whatever zone they are written in", () => {
    const calendar = [
      busy("Lisbon", "2027-01-29T00:00:00+00:00", "2027-01-29T01:00:00+00:00"),
      busy("Kigali", "2027-01-29T02:00:00+02:00", "2027-01-29T03:00:00+02:00"),
      busy("Google", new Date("2027-01-28T18:00:00-05:00"), new Date("2027-01-28T18:45:00-05:00")),
    ];
    expect(overlapsOf(event, calendar)).toEqual(["Lisbon", "Kigali", "Google"]);
  });

  it("names a course by its number, once", () => {
    const org = "15-122 Principles of Imperative Computation";
    const calendar = ["15122 Lec 1", "15122 A"].map((title) =>
      busy(title, "2027-01-28T23:00:00Z", "2027-01-29T00:00:00Z", org),
    );
    expect(overlapsOf(event, calendar)).toEqual(["15-122"]);
  });

  it("names the club, since many events are a 'Club Meeting'", () => {
    const meeting = busy("Club Meeting", event.start_datetime, event.end_datetime, "Origami Club");
    expect(overlapsOf(event, [meeting])).toEqual(["Origami Club"]);
  });

  it("leaves out what only touches it, lasts all day or for days, or is the event itself", () => {
    const calendar = [
      busy("Before", "2027-01-28T22:30:00Z", "2027-01-28T23:30:00Z"),
      busy("After", "2027-01-29T00:30:00Z", "2027-01-29T01:30:00Z"),
      busy("Holiday", "2027-01-28", "2027-01-29", undefined, { allDay: true }),
      busy("Merch sale", "2027-01-01T00:00:00Z", "2027-03-01T00:00:00Z"),
      busy("Deadline", "2027-01-28T23:59:00Z", "2027-01-28T23:59:00Z"),
      busy("Added", event.start_datetime, event.end_datetime, undefined, {
        extendedProps: { event_id: 7 },
      }),
      busy("Chess night", event.start_datetime, event.end_datetime),
    ];
    expect(overlapsOf(event, calendar)).toEqual([]);
    expect(overlapsOf({ ...event, is_all_day: true }, calendar)).toEqual([]);
  });
});
