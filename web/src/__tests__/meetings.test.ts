import { afterEach, describe, expect, it, vi } from "vitest";
import type { Series } from "../app/utils/types";

/** The module as it is for someone in `timezone`: its formats keep the one they were made in. */
const seenFrom = (timezone: string) => {
  vi.stubEnv("TZ", timezone);
  vi.resetModules();
  return import("../app/utils/meetings");
};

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
