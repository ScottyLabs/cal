import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { groupMeetings } from "../app/utils/meetings";
import type { EventOccurrence, Series } from "../app/utils/types";

let id = 0;
const meeting = (title: string, start: string, hours = 1, location = "DH 1211") =>
  ({
    id: ++id,
    title,
    location,
    start_datetime: start,
    end_datetime: new Date(Date.parse(start) + hours * 3600_000).toISOString(),
    event_timezone: "America/New_York",
    is_all_day: false,
  }) as EventOccurrence;

const read = (events: EventOccurrence[]) =>
  groupMeetings(events).map(({ next, rhythm, dates }) => ({
    id: next.id,
    rhythm: rhythm.map(({ days, hours }) => `${days}, ${hours}`),
    dates,
  }));

describe("groupMeetings", () => {
  beforeEach(() => vi.stubEnv("TZ", "America/New_York"));
  afterEach(() => vi.unstubAllEnvs());

  it("reads weekly events back as one meeting, across a break and a clock change", () => {
    const events = ["02-27T22", "03-06T22", "03-20T21", "03-27T21"].map((start) =>
      meeting("Pitch", `2027-${start}:00:00Z`),
    );
    expect(read(events)).toEqual([
      { id: events[0]!.id, rhythm: ["Saturdays, 5:00 - 6:00 PM"], dates: [] },
    ]);
  });

  it("joins days with the same hours and keeps different hours apart", () => {
    const events = [0, 7, 14].flatMap((days) =>
      [
        [19, 0, 2],
        [21, 0, 2],
        [23, 22, 1],
      ].map(([day, hour, length]) =>
        meeting(
          "Practice",
          new Date(Date.UTC(2027, 0, day! + days + (hour ? 0 : 1), hour)).toISOString(),
          length,
        ),
      ),
    );
    expect(read(events)[0]!.rhythm).toEqual([
      "Tuesdays and Thursdays, 7:00 - 9:00 PM",
      "Saturdays, 5:00 - 6:00 PM",
    ]);
  });

  it("does not call every other week weekly", () => {
    const events = ["01-28", "02-11", "02-25", "03-25"].map((day) =>
      meeting("Printing", `2027-${day}T00:00:00Z`),
    );
    expect(read(events)[0]!.rhythm).toEqual(["Every other Wednesday, 7:00 - 8:00 PM"]);
  });

  it("lists the dates of what has no rhythm", () => {
    const events = [
      meeting("Workshop", "2027-01-19T17:00:00Z"),
      meeting("Workshop", "2027-01-26T17:00:00Z"),
      meeting("Workshop", "2027-01-27T17:00:00Z", 1, "GHC 4401"),
    ];
    expect(read(events)).toEqual([
      {
        id: events[0]!.id,
        rhythm: [],
        dates: ["Tue, Jan 19, 12:00 - 1:00 PM", "Tue, Jan 26, 12:00 - 1:00 PM"],
      },
      { id: events[2]!.id, rhythm: [], dates: ["Wed, Jan 27, 12:00 - 1:00 PM"] },
    ]);
  });
});

/** The module as it is for someone in `timezone`: its formats keep the one they were made in. */
const seenFrom = (timezone: string) => {
  vi.stubEnv("TZ", timezone);
  vi.resetModules();
  return import("../app/utils/meetings");
};

describe("nextDate", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-23T17:00:00Z"), toFake: ["Date"] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  const at = (start_datetime: string, is_all_day = false) => ({
    start_datetime,
    is_all_day,
    event_timezone: "America/New_York",
  });

  it.each([
    ["2026-12-23T14:00:00Z", "Next: Today, 9 AM"],
    ["2026-12-24T23:30:00Z", "Next: Tomorrow, 6:30 PM"],
    ["2026-12-29T22:00:00Z", "Next: Tue, 5 PM"],
    ["2026-12-30T22:00:00Z", "Next: Wed, Dec 30, 5 PM"],
    ["2026-09-04T13:00:00Z", "Now"],
  ])("reads %s as %s", async (start, text) => {
    const { nextDate } = await seenFrom("America/New_York");
    expect(nextDate(at(start))).toBe(text);
  });

  it("keeps the day of an all-day event for someone in another timezone", async () => {
    const { nextDate } = await seenFrom("America/Los_Angeles");
    expect(nextDate(at("2026-12-26T05:00:00Z", true))).toBe("Next: Sat");
    expect(nextDate(at("2026-12-26T18:00:00Z"))).toBe("Next: Sat, 10 AM");
  });
});

describe("usualTimes", () => {
  afterEach(() => vi.unstubAllEnvs());
  const practice = {
    start_datetime: "2027-01-20T00:00:00Z",
    event_timezone: "America/New_York",
    usual_days: [
      { day: "SU", time: "17:30" },
      { day: "TU", time: "19:00" },
      { day: "TH", time: "19:00" },
    ],
  } as Series;

  it("joins the days with the same time", async () => {
    const { usualTimes } = await seenFrom("America/New_York");
    expect(usualTimes(practice)).toEqual([
      "Most Sundays, 5:30 PM",
      "Most Tuesdays and Thursdays, 7 PM",
    ]);
  });

  it("leaves out a time that varies", async () => {
    const { usualTimes } = await seenFrom("America/New_York");
    expect(usualTimes({ ...practice, usual_days: [{ day: "SA", time: null }] })).toEqual([
      "Most Saturdays",
    ]);
  });

  it("follows the clock of someone in another timezone", async () => {
    const { usualTimes } = await seenFrom("Asia/Qatar");
    expect(usualTimes(practice)).toEqual([
      "Most Mondays, 1:30 AM",
      "Most Wednesdays and Fridays, 3 AM",
    ]);
  });
});
