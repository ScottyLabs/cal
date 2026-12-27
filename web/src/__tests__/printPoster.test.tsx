import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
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
} as EventPage;

afterEach(() => vi.unstubAllEnvs());

it.each(["America/Boise", "Asia/Qatar"])("says the time where the event is, in %s", (zone) => {
  vi.stubEnv("TZ", zone);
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
