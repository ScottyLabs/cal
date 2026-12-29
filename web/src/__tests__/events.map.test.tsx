import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useAuth } from "~/context/AuthContext";
import Frame from "../app/components/frame/Frame";
import Providers from "../app/components/frame/Providers";
import EventsPage from "../app/events/page";
import { memory } from "../app/hooks/useRemembered";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import { section, term } from "./hosts";
import type { Session } from "../app/utils/session";

vi.mock("../app/utils/api/schedules", () => ({
  getSchedule: vi.fn(),
  listSchedules: () => Promise.resolve([]),
}));

const HOUR = 3600_000;
let id = 0;

/** On January 22, 2027, unless `start` has a day. */
function event(title: string, start: string, hours: number, more: Partial<Session> = {}): Session {
  const from = new Date(start.includes("T") ? start : `2027-01-22T${start}`);
  return {
    event_id: ++id,
    day: from.toLocaleDateString("en-CA"),
    title,
    start: from.toISOString(),
    end: new Date(from.getTime() + hours * HOUR).toISOString(),
    all_day: false,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    location: "",
    host_id: 7,
    host: "KGB",
    kind: "event",
    repeats: null,
    going: false,
    every: false,
    ...more,
  };
}
const help = (start: string, course: number) =>
  event("Office hours", start, 2, {
    kind: "help",
    host_id: course,
    course_id: course,
    host: course === 1 ? "15-122 Principles of Imperative Computation" : "21-127 Concepts",
    location: "GHC 4215",
  });

let campus: Session[];
let failing: boolean;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-22T19:14") });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addListener() {}, removeListener() {} }));
  // The list view loads more when its end is near.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("innerWidth", 1280);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  memory.clear();
  failing = false;
  campus = [
    event("Swing dance", "18:00", 3, { location: "Wiegand Gym" }),
    event("Board games", "18:30", 3.5, { location: "CUC" }),
    event("Lunch", "12:00", 1, { location: "CUC" }),
    event("Venture night", "17:00", 3.5, { location: "Simmons Auditorium" }),
    help("19:00", 1),
    // Of a course that is only open beside the page.
    help("19:00", 2),
    event("Trivia", "19:00", 1, { location: "Zoom", topics: ["Free Food"] }),
    event("Movie", "20:00", 2, { location: "DH 2210" }),
    event("Merch sale", "2027-01-04T09:00", 24 * 40, { location: "CUC" }),
  ];
  vi.mocked(getSchedule).mockResolvedValue({
    schedule_id: 1,
    courses: [
      {
        org_id: 1,
        name: "15-122 Principles of Imperative Computation",
        terms: [term([section("A", [])], { chosen: ["A"] })],
      },
    ],
    clubs: [],
  });
  vi.spyOn(api, "get").mockImplementation((path, config) => {
    if (path === "/search") return Promise.resolve({ data: { hosts: [], events: [] } });
    if (!path.startsWith("/calendar")) return Promise.resolve({ data: [] });
    if (failing) return Promise.reject(new Error("500"));
    const { start, end } = config!.params as { start: string; end: string };
    const [from, to] = [new Date(`${start}T00:00`), new Date(`${end}T00:00`)];
    const data = campus.filter((s) => new Date(s.start) < to && new Date(s.end) > from);
    return Promise.resolve({ data });
  });
});

afterEach(() => {
  Object.assign(useAuth(), { isSignedIn: true });
  vi.stubGlobal("innerWidth", 1024);
  vi.useRealTimers();
});

function open(address = "/events?view=map") {
  window.history.replaceState(null, "", address);
  return render(
    <Providers>
      <Frame>
        <EventsPage />
      </Frame>
    </Providers>,
  );
}
const loaded = () => screen.findByRole("link", { name: /Swing dance/ });
const slider = () => screen.getByRole("slider", { name: "Time" });
const says = () => slider().getAttribute("aria-valuetext");
const list = () => screen.getByRole("region", { name: "On the map" });
/** Each building in the list, with what is on in it. */
const buildings = () =>
  within(list())
    .getAllByRole("heading", { level: 3 })
    .map((heading) => [
      heading.textContent,
      ...within(heading.parentElement!)
        .queryAllByRole("link")
        .map((link) => link.textContent.replaceAll("\u00A0", " ")),
    ]);
const shape = (code: string) =>
  document.querySelector<SVGElement>(`path[data-building="${code}"]`)!;
const lit = () =>
  [...document.querySelectorAll<SVGElement>("path[data-building]")]
    .filter(({ style }) => style.fill)
    .map(({ dataset }) => dataset.building);
const key = (name: string, times = 1) => {
  for (let i = 0; i < times; i++) fireEvent.keyDown(slider(), { key: name });
};

it("opens at now, with what is on by building", async () => {
  open();
  await loaded();
  expect(screen.getByText("7:10")).toHaveTextContent("7:10 PM");
  expect(screen.getByText("Friday, January 22")).toBeInTheDocument();
  expect(says()).toBe("7:10 PM, 5 events");
  expect(lit()).toEqual(["CUC", "GHC", "TEP"]);
  expect(within(list()).getByRole("heading", { name: "5 events" })).toBeInTheDocument();
  expect(within(list()).getByText("5 fit your schedule")).toBeInTheDocument();
  expect(buildings()).toEqual([
    ["CUC", "Swing danceWiegand Gym, until 9 PM", "Board gamesUntil 10 PM"],
    ["TEP", "Venture nightSimmons Auditorium, until 8:30 PM"],
    ["GHC", "15-122 office hoursGHC 4215, until 9 PM"],
    ["Other locations", "TriviaZoom, until 8 PM"],
  ]);
  expect(within(list()).getByRole("heading", { name: "Happening now" })).toBeInTheDocument();
  expect(within(list()).getByRole("link", { name: /Merch sale/ })).toHaveTextContent(
    /Until Sat, Feb 13$/,
  );
  expect(
    document.querySelector("svg[viewBox] path[data-building]")!.closest("svg"),
  ).toHaveAttribute("aria-hidden", "true");
  // Now is not in the address, so that a bookmark is always about now.
  expect(window.location.search).toBe("?view=map");
  expect(screen.queryByRole("button", { name: "Now" })).not.toBeInTheDocument();
});

it("opens at the next time that something is on", async () => {
  vi.setSystemTime(new Date("2027-01-22T03:00"));
  open();
  await waitFor(() => expect(says()).toBe("12 PM, 1 event"));
  expect(screen.getByText("12:00")).toBeInTheDocument();
});

it("lights buildings up and lets them go dark, each in its own ink", async () => {
  open();
  await loaded();
  const ink = (code: string) => shape(code).style.fill;
  const before = ["CUC", "GHC", "TEP"].map(ink);
  expect(new Set(before).size).toBe(3);
  key("ArrowRight", 5);
  expect(says()).toBe("8 PM, 5 events");
  expect(lit()).toEqual(["CUC", "DH", "GHC", "TEP"]);
  expect(["CUC", "GHC", "TEP"].map(ink)).toEqual(before);
  key("PageUp", 2);
  expect(lit()).toEqual([]);
  expect(within(list()).getByRole("heading", { name: "No events" })).toBeInTheDocument();
  key("End");
  expect(says()).toBe("11:50 PM, no events");
  key("Home");
  expect(says()).toBe("8 AM, no events");

  fireEvent.click(screen.getByRole("button", { name: "Now" }));
  expect(says()).toBe("7:10 PM, 5 events");
});

it("moves with a finger or the mouse anywhere along the bars", async () => {
  open();
  await loaded();
  const bars = slider();
  bars.getBoundingClientRect = () => ({ left: 100, width: 960 }) as DOMRect;
  let captured = false;
  Object.assign(bars, {
    setPointerCapture: () => (captured = true),
    hasPointerCapture: () => captured,
  });
  // From 8 AM to midnight an hour is 60 pixels here. Without pressing nothing moves.
  fireEvent.pointerMove(bars, { clientX: 340 });
  expect(says()).toBe("7:10 PM, 5 events");
  fireEvent.pointerDown(bars, { clientX: 340, button: 0 });
  expect(says()).toBe("12 PM, 1 event");
  fireEvent.pointerMove(bars, { clientX: 822 });
  expect(says()).toBe("8 PM, 5 events");
  fireEvent.pointerMove(bars, { clientX: 5000 });
  expect(says()).toBe("11:50 PM, no events");
  // Dragging does not scroll the page.
  expect(bars).toHaveClass("touch-none");
});

it("keeps the day and the time in the address, and opens there", async () => {
  const { unmount } = open();
  await loaded();
  key("ArrowRight", 5);
  await waitFor(() => expect(window.location.search).toBe("?view=map&day=2027-01-22&time=20%3A00"));
  unmount();

  vi.setSystemTime(new Date("2027-01-24T09:00"));
  open("/events?view=map&day=2027-01-22&time=20:00");
  await screen.findByRole("link", { name: /Movie/ });
  expect(says()).toBe("8 PM, 5 events");
  expect(screen.getByText("Friday, January 22")).toBeInTheDocument();
});

it("goes to another day at the same time", async () => {
  campus.push(event("Brunch", "2027-01-23T18:00", 3, { location: "TCS Hall" }));
  open();
  await loaded();
  fireEvent.click(screen.getByRole("button", { name: "Next day" }));
  expect(await screen.findByText("Saturday, January 23")).toBeInTheDocument();
  expect(says()).toBe("7:10 PM, 1 event");
  expect(lit()).toEqual(["TCS"]);
  // It is not today there.
  expect(within(list()).getByRole("heading", { name: "All day" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
  expect(says()).toBe("7:10 PM, 5 events");
});

it("shows only the building that is tapped, until it is tapped again", async () => {
  open();
  await loaded();
  fireEvent.click(shape("DH"));
  expect(buildings()).toHaveLength(4);
  fireEvent.click(shape("TEP"));
  expect(buildings()).toEqual([["TEP", "Venture nightSimmons Auditorium, until 8:30 PM"]]);
  expect(within(list()).getByText("1 event in TEP")).toBeInTheDocument();
  expect(shape("CUC")).toHaveClass("opacity-25");
  expect(shape("TEP")).not.toHaveClass("opacity-25");

  key("PageUp", 2);
  expect(within(list()).getByText("No events in TEP")).toBeInTheDocument();
  key("PageDown", 2);
  fireEvent.click(shape("TEP"));
  expect(buildings()).toHaveLength(4);

  fireEvent.click(shape("CUC"));
  fireEvent.click(screen.getByRole("button", { name: "Show all" }));
  expect(buildings()).toHaveLength(4);
});

it("brings out the building of the row that is pointed at", async () => {
  open();
  const row = (await loaded()).closest("li")!;
  fireEvent.mouseEnter(row);
  expect(shape("TEP")).toHaveClass("opacity-25");
  expect(shape("CUC")).not.toHaveClass("opacity-25");
  fireEvent.mouseLeave(row);
  expect(shape("TEP")).not.toHaveClass("opacity-25");
});

it("says what fits the schedule, and what overlaps it", async () => {
  campus.push(
    event("15122 A", "18:30", 1, {
      kind: "class",
      section: "A",
      host_id: 1,
      going: true,
      host: "15-122 X",
    }),
  );
  open();
  expect(await loaded()).toHaveTextContent("Overlaps 15-122");
  // Office hours are open for hours, to come and go.
  expect(within(list()).getByText("1 fits your schedule")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fits your schedule" }));
  await waitFor(() => expect(lit()).toEqual(["GHC"]));
  expect(within(list()).getByText("1 event")).toBeInTheDocument();
});

it("has the search and the filters of the list", async () => {
  open();
  await loaded();
  fireEvent.click(screen.getByRole("button", { name: "Free food" }));
  await waitFor(() => expect(lit()).toEqual([]));
  expect(buildings()).toEqual([["Other locations", "TriviaZoom, until 8 PM"]]);
  fireEvent.click(screen.getByRole("button", { name: "All" }));
  fireEvent.change(screen.getByRole("searchbox", { name: "Search events" }), {
    target: { value: "venture" },
  });
  await waitFor(() => expect(lit()).toEqual(["TEP"]));
  fireEvent.click(screen.getByRole("button", { name: "Free food" }));
  expect(
    await screen.findByRole("heading", { name: 'No free food events match "venture"' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Your clubs" }));
  expect(await screen.findByText("Follow clubs to see their events here.")).toBeInTheDocument();
});

it("goes between the list and the map, and Back undoes it", async () => {
  open("/events");
  await screen.findAllByRole("link", { name: /Swing dance/ });
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  expect(screen.getByRole("region", { name: "Your day" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Map" }));
  expect(screen.getByRole("button", { name: "Map" })).toHaveAttribute("aria-pressed", "true");
  await waitFor(() => expect(says()).toBe("7:10 PM, 5 events"));
  // What is on takes the place of the day.
  expect(screen.queryByRole("region", { name: "Your day" })).not.toBeInTheDocument();
  expect(list()).toBeInTheDocument();

  key("ArrowRight");
  await waitFor(() => expect(window.location.search).toContain("time="));
  fireEvent.click(screen.getByRole("button", { name: "List" }));
  expect(window.location.search).toBe("");
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  act(() => window.history.back());
  await screen.findByRole("slider");
  expect(says()).toBe("7:20 PM, 5 events");
});

it("opens an event in place of the list, and the map stays", async () => {
  open();
  fireEvent.click(await loaded());
  expect(window.location.search).toBe(`?view=map&open=event-${campus[0]!.event_id}.2027-01-22`);
  expect(screen.queryByRole("region", { name: "On the map" })).not.toBeInTheDocument();
  expect(says()).toBe("7:10 PM, 5 events");
  expect(shape("TEP")).toHaveClass("opacity-25");
  // The time that it was moved to stays when the event is closed.
  key("ArrowRight", 5);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await screen.findByRole("region", { name: "On the map" });
  expect(says()).toBe("8 PM, 5 events");

  fireEvent.click(await loaded());
  fireEvent.click(shape("TEP"));
  await screen.findByRole("region", { name: "On the map" });
  expect(buildings()).toEqual([["TEP", "Venture nightSimmons Auditorium, until 8:30 PM"]]);
});

it("has the list under the map on a phone", async () => {
  vi.stubGlobal("innerWidth", 390);
  open();
  await loaded();
  expect(screen.getAllByRole("region", { name: "On the map" })).toHaveLength(1);
  // The keyboard gets to the bars first, and they stay at the bottom.
  const bars = slider().parentElement!;
  expect(bars).toHaveClass("sticky", "bottom-0", "order-last");
  expect(bars.compareDocumentPosition(list())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

it("works without signing in", async () => {
  Object.assign(useAuth(), { isSignedIn: false });
  campus = campus.filter(({ kind }) => kind === "event");
  open();
  await loaded();
  expect(api.get).toHaveBeenCalledWith("/calendar/campus", expect.anything());
  expect(within(list()).getByText("4 events")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Your clubs" })).not.toBeInTheDocument();
});
