import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetAll } from "../app/data/store";
import { campusOn, stopsOn, tonightOf } from "../app/components/focus/stops";
import Frame from "../app/components/frame/Frame";
import Providers from "../app/components/frame/Providers";
import FocusPage from "../app/focus/page";
import { api } from "../app/utils/api/api";
import { fetchSessions } from "../app/utils/api/calendar";
import { checkGoogleAuthStatus } from "../app/utils/api/googleCalendar";
import { fetchWalks } from "../app/utils/api/places";
import { moonPath, moonPhase, sunOver } from "../app/utils/sky";
import { getSchedule } from "../app/utils/api/schedules";
import { session, WITH_CLASSES } from "./hosts";

vi.hoisted(() => (process.env.TZ = "America/New_York"));
vi.mock("../app/utils/api/calendar");
vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../app/utils/api/schedules")>()),
  getSchedule: vi.fn(),
}));

const DAY = "2027-01-12";
const at = (time: string) => new Date(`${DAY}T${time}:00-05:00`);
const lecture = session(1, `${DAY}T10:00`, { going: true, location: "GHC 4401" });
const games = session(2, `${DAY}T19:00`, {
  going: true,
  kind: "event",
  title: "Board Games",
  host: "KGB",
  location: "CUC Danforth Lounge",
});

describe("the sky", () => {
  it("has the sun where it is over Pittsburgh", () => {
    // At noon on the clock of the sun, on the shortest and the longest day.
    expect(sunOver(new Date("2026-12-21T17:18:00Z")).height).toBeCloseTo(26.1, 0);
    const { height, side } = sunOver(new Date("2027-06-21T17:22:00Z"));
    expect([Math.round(height), Math.round(side / 10) * 10]).toEqual([73, 180]);
    // It rises in the southeast in January, and is in the southwest in the afternoon.
    expect(sunOver(at("08:00")).side).toBeCloseTo(120, -1);
    expect(sunOver(at("16:00")).side).toBeCloseTo(230, -1);
    // It sets at 5:15 PM that day.
    expect(sunOver(at("16:55")).height).toBeGreaterThan(0);
    expect(sunOver(at("17:35")).height).toBeLessThan(0);
  });

  it("has the moon as it is that night", () => {
    // A new moon on January 7, a first quarter on the 15th, a full one on the 22nd.
    expect(moonPhase(new Date("2027-01-07T20:25:00Z")) % 1).toBeCloseTo(0, 1);
    expect(moonPhase(new Date("2027-01-15T20:35:00Z"))).toBeCloseTo(0.25, 1);
    expect(moonPhase(new Date("2027-01-22T12:18:00Z"))).toBeCloseTo(0.5, 1);
    // The right half is lit in the first quarter, the left one in the last.
    expect(moonPath(0.25)).toContain("A1 1 0 0 1 0 1");
    expect(moonPath(0.75)).toContain("A1 1 0 0 0 0 1");
  });
});

it("stops where the person goes, once for what is at the same time", () => {
  const other = session(3, `${DAY}T13:00`, { going: false });
  const canceled = session(4, `${DAY}T14:00`, { going: true, canceled: true });
  const review = { ...games, event_id: 5, title: "Review", start: `${DAY}T19:30:00-05:00` };
  const tomorrow = session(6, "2027-01-13T10:00", { going: true });
  const stops = stopsOn([games, tomorrow, review, canceled, other, lecture], DAY);
  expect(stops.map(({ name, place }) => [name, place])).toEqual([
    ["15-122", "GHC 4401"],
    ["Board Games, Review", "CUC Danforth Lounge"],
  ]);
});

it("says that a final exam is one", () => {
  const final = { ...lecture, section: "Final exam", location: "TEP 1403" };
  const [stop] = stopsOn([final], DAY);
  expect([stop!.name, stop!.place]).toEqual(["15-122 Final exam", "TEP 1403"]);
});

it("shows someone without an account what is on campus, in one building after the other", () => {
  const same = { ...games, event_id: 3, title: "Trivia", location: "GHC 4401" };
  const unknown = session(4, `${DAY}T12:00`, { kind: "event", location: "TBA" });
  const open = [games, same, unknown, lecture].map((one) => ({ ...one, going: false }));
  expect(campusOn(open, DAY).map(({ name }) => name)).toEqual(["Board Games"]);
});

it("counts what is still on until the morning", () => {
  const late = session(7, `${DAY}T23:00`, { kind: "event" });
  const over = session(8, `${DAY}T12:00`, { kind: "event" });
  const next = session(9, "2027-01-13T10:00", { kind: "event" });
  expect(tonightOf([games, late, over, next, lecture], at("19:10"))).toEqual(["2", "7"]);
});

describe("the screen", () => {
  const show = async (time: string, sessions = [lecture, games], text = "15-122") => {
    vi.useFakeTimers({ now: at(time), toFake: ["Date"] });
    vi.mocked(fetchSessions).mockResolvedValue(sessions);
    // As by its address, where nothing else of the app is.
    window.history.replaceState(null, "", "/focus");
    render(
      <Providers>
        <Frame>
          <FocusPage />
        </Frame>
      </Providers>,
    );
    return screen.findByText(text);
  };
  beforeEach(() => {
    vi.mocked(fetchSessions).mockReset();
    vi.mocked(getSchedule).mockResolvedValue(WITH_CLASSES);
  });
  afterEach(() => void vi.useRealTimers());

  it("says until when the person is free", async () => {
    vi.mocked(checkGoogleAuthStatus).mockResolvedValueOnce({ authorized: true, expired: false });
    vi.spyOn(api, "get").mockResolvedValueOnce({ data: [{ id: "me", primary: true }] });
    const [start, end] = [at("15:00").toISOString(), at("16:00").toISOString()];
    const dentist = { id: "1", title: "Dentist", start, end, busy: true, calendarId: "me" };
    vi.spyOn(api, "post").mockResolvedValueOnce({ data: { events: [dentist], failed: [] } });
    await show("11:20", undefined, "Free until 3 PM");
  });

  it("asks for courses before it calls anyone free", async () => {
    vi.mocked(getSchedule).mockResolvedValue({ schedule_id: 1, courses: [], clubs: [] });
    await show("11:20", [games], "Add your courses");
    expect(screen.getByText("Next: Board Games, 7 PM")).toBeInTheDocument();
    expect(screen.queryByText(/Free/)).not.toBeInTheDocument();
  });

  it("says what is on, and what comes after it", async () => {
    await show("10:20");
    expect(screen.getByText("15-122 until 11 AM")).toBeInTheDocument();
    expect(screen.getByText("Next: Board Games, 7 PM")).toBeInTheDocument();
  });

  it("says that it is time to go ten minutes before, and not during something else", async () => {
    await show("09:52", [lecture], "8 min");
    cleanup();
    forgetAll();
    const before = session(8, `${DAY}T09:00`, { going: true, host: "21-241 Matrices" });
    await show("09:52", [before, lecture]);
    expect(screen.getByText("21-241 until 10 AM")).toBeInTheDocument();
    expect(screen.queryByText("8 min")).not.toBeInTheDocument();
  });

  it("says it earlier or later by the walk, where that is known", async () => {
    vi.mocked(fetchWalks).mockResolvedValue({ DH: { GHC: 960 } });
    const before = session(8, `${DAY}T08:00`, { going: true, location: "DH 2210" });
    // 12 minutes on foot, and 3 to spare.
    await show("09:44", [{ ...before, host: "21-241 Matrices" }, lecture]);
    expect(screen.queryByText("16 min")).not.toBeInTheDocument();
    cleanup();
    forgetAll();
    await show("09:45", [{ ...before, host: "21-241 Matrices" }, lecture], "15 min");
  });

  it("does not call a day free that it could not load", async () => {
    vi.useFakeTimers({ now: at("12:00"), toFake: ["Date"] });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let fail: (error: Error) => void = () => undefined;
    vi.mocked(fetchSessions).mockImplementation(() => new Promise((_, reject) => (fail = reject)));
    render(
      <Providers>
        <FocusPage />
      </Providers>,
    );
    await waitFor(() => expect(fetchSessions).toHaveBeenCalled());
    expect(screen.getByText("cmucal.com/focus")).toBeInTheDocument();
    expect(screen.queryByText("Free all day")).not.toBeInTheDocument();
    fail(new Error("offline"));
    expect(await screen.findByText("Couldn't load your day")).toBeInTheDocument();
  });

  it("is a poster on a day with nothing on it, and closes with Escape", async () => {
    await show("12:00", [], "Free all day");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(useRouter().push).toHaveBeenCalledWith("/");
  });
});
