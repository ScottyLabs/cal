import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { posterThere } from "@components/event/posterThere";
import PrintPoster from "@components/event/PrintPoster";
import type { EventPage } from "../app/utils/types";

const page = {
  title: "Trivia",
  host: { id: 4, name: "KGB", logo: null, kind: "club", course_number: null },
  all_day: false,
  timezone: "America/New_York",
  date: { start: "2027-01-23T22:00:00Z", end: "2027-01-23T23:00:00Z", location: "DH 1211" },
  poster: null,
  picture: null,
  repeats: null,
  next_dates: [],
} as unknown as EventPage;

afterEach(() => vi.unstubAllEnvs());

it("says the time where the event is", () => {
  vi.stubEnv("TZ", "Asia/Qatar");
  expect(posterThere(page).start.getHours()).toBe(17);
});

it("has everything someone at a wall needs, and a code that leads to the event", async () => {
  Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() } });
  const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
  render(<PrintPoster page={page} link="https://cmucal.com/events/5" />);
  expect(screen.getByRole("heading", { name: "Trivia" })).toBeInTheDocument();
  expect(screen.getByText(/Sat, Jan 23, 5 - 6 PM/)).toHaveTextContent("DH 1211");
  expect(screen.getByRole("img", { name: "QR code of the event" })).toBeInTheDocument();
  await vi.waitFor(() => expect(print).toHaveBeenCalledOnce());
});

it("is right all semester for a weekly meeting, and says that people have to sign up", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-10T17:00:00Z") });
  onTestFinished(() => void vi.useRealTimers());
  vi.spyOn(window, "print").mockImplementation(() => undefined);
  const weekly = {
    ...page,
    repeats: "weekly",
    next_dates: [page.date, page.date],
    guest_list: true,
  } as EventPage;
  render(<PrintPoster page={weekly} link="https://cmucal.com/events/5" />);
  const facts = screen.getByText(/^Saturdays, 5 - 6 PM/);
  expect(facts).toHaveTextContent("Saturdays, 5 - 6 PMFrom Jan 23DH 1211KGBSign up to attend");
});
