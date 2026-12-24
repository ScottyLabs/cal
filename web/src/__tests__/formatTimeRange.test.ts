import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatForViewer, formatTimeRange } from "../app/utils/dateService";

const NY = "America/New_York";
const DOHA = "Asia/Qatar";

describe("formatTimeRange for a viewer in Pittsburgh", () => {
  beforeEach(() => vi.stubEnv("TZ", NY));
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    [
      "same half of the day",
      "2027-01-11T14:00Z",
      "2027-01-11T15:15Z",
      "Mon, Jan 11, 9:00 - 10:15 AM",
    ],
    ["AM to PM", "2027-01-11T16:00Z", "2027-01-11T18:15Z", "Mon, Jan 11, 11:00 AM - 1:15 PM"],
    [
      "several days",
      "2027-02-06T15:00Z",
      "2027-02-07T22:00Z",
      "Sat, Feb 6, 10:00 AM - Sun, Feb 7, 5:00 PM",
    ],
    // Clocks go forward at 2 AM on March 14, 2027.
    [
      "across a DST change",
      "2027-03-14T06:30Z",
      "2027-03-14T07:30Z",
      "Sun, Mar 14, 1:30 - 3:30 AM",
    ],
  ])("formats %s", (_, start, end, expected) => {
    expect(formatTimeRange(start, end)).toBe(expected);
    expect(formatTimeRange(start, end, NY)).toBe(expected);
  });

  it("shows another campus's own time, day and zone", () => {
    expect(formatTimeRange("2027-01-12T05:30Z", "2027-01-12T06:45Z", DOHA)).toBe(
      "Tue, Jan 12, 8:30 - 9:45 AM GMT+3",
    );
    // Still Monday evening in Pittsburgh.
    expect(formatTimeRange("2027-01-11T23:00Z", "2027-01-12T00:15Z", DOHA)).toBe(
      "Tue, Jan 12, 2:00 - 3:15 AM GMT+3",
    );
  });

  it("labels no zone when the event's zone currently reads the same", () => {
    expect(formatTimeRange("2027-01-11T14:00Z", "2027-01-11T15:00Z", "America/Toronto")).toBe(
      "Mon, Jan 11, 9:00 - 10:00 AM",
    );
  });

  it("shows only the days of an all-day event, whose end is the next midnight", () => {
    expect(formatTimeRange("2027-01-11T05:00Z", "2027-01-12T05:00Z", NY, true)).toBe("Mon, Jan 11");
    expect(formatTimeRange("2027-01-11T05:00Z", "2027-01-13T05:00Z", NY, true)).toBe(
      "Mon, Jan 11 - Tue, Jan 12",
    );
  });
});

it("shows what the calendar shows to someone away from campus", () => {
  vi.stubEnv("TZ", "America/Boise");
  const [start, end] = ["2027-02-02T18:00Z", "2027-02-02T18:50Z"];
  expect(formatForViewer(start, end, NY)).toBe("Tue, Feb 2, 11:00 - 11:50 AM MST");
  expect(formatForViewer(start, end, "America/Denver")).toBe("Tue, Feb 2, 11:00 - 11:50 AM");
  vi.unstubAllEnvs();
});
