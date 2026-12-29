import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import ClubsPage from "../app/clubs/page";
import DayPanel from "../app/components/calendar/DayPanel";
import Providers from "../app/components/frame/Providers";
import { memory } from "../app/hooks/useRemembered";
import { api } from "../app/utils/api/api";
import { fetchSessions } from "../app/utils/api/calendar";
import type { Session } from "../app/utils/session";

// Someone from Pittsburgh who is home over break.
vi.hoisted(() => (process.env.TZ = "America/Boise"));
vi.mock("../app/utils/api/calendar");

const meeting = {
  title: "Board Games",
  is_all_day: false,
  event_timezone: "America/New_York",
  location: "CUC",
  repeats: null,
};
const club = { id: 9, name: "Board Game Club", logo: null, tags: [], about: null, managed: false };

beforeEach(() => {
  memory.clear();
  // 10:30 PM on the 2nd at home, and half past midnight on campus.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-02-03T05:30:00Z") });
  vi.mocked(fetchSessions).mockResolvedValue([]);
});

it("lists the times of campus, and says so", async () => {
  const next = { ...meeting, start_datetime: "2027-02-03T18:00:00Z" };
  vi.spyOn(api, "get").mockResolvedValue({ data: [{ ...club, next }] });
  render(<ClubsPage />, { wrapper: Providers });
  expect(await screen.findByText(/^Today, 1 PM, /)).toBeInTheDocument();
  expect(screen.getByText("Pittsburgh time")).toBeInTheDocument();
});

it("has the day that it is on campus", async () => {
  const event = {
    event_id: 1,
    day: "2027-02-03",
    title: "Board Games",
    start: "2027-02-03T23:00:00Z",
    end: "2027-02-04T00:00:00Z",
    all_day: false,
    timezone: "America/New_York",
    location: "CUC",
    host_id: 9,
    host: "Board Game Club",
    kind: "event",
    repeats: null,
    going: true,
    every: false,
  } satisfies Session;
  vi.mocked(fetchSessions).mockResolvedValue([event]);
  render(<DayPanel />, { wrapper: Providers });
  expect(await screen.findByRole("link", { name: /Board Games/ })).toBeInTheDocument();
  expect(screen.getByText("Wednesday, February 3")).toBeInTheDocument();
  expect(screen.getByText("6 PM")).toBeInTheDocument();
});
