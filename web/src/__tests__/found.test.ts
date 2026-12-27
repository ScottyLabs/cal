import { expect, it } from "vitest";
import type { EventPage } from "../app/utils/types";
import { eventData } from "../server/found";

const event = {
  id: 5,
  title: "Fair",
  description: null,
  host: { id: 1, name: "Dev Student", kind: "person" },
  all_day: true,
  timezone: "America/New_York",
  date: { start: "2027-01-11T05:00:00+00:00", end: "2027-01-13T05:00:00+00:00", location: "" },
} as unknown as EventPage;

it("gives search engines the days of an event, and never the name of a student", () => {
  const data = eventData(event);
  expect(data).toMatchObject({ startDate: "2027-01-11", endDate: "2027-01-12" });
  expect(JSON.stringify(data)).not.toContain("Dev Student");
});
