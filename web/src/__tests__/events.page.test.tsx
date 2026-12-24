import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import EventsPage from "../app/(calendar)/events/page";
import { memory } from "../app/hooks/useRemembered";
import { api } from "../app/utils/api/api";
import type { Session } from "../app/utils/session";
import { useCalendar } from "../context/CalendarContext";
import { Providers } from "./test-utils";

const HOUR = 3600_000;
const at = (day: string, time: string) => new Date(`${day}T${time}`);

let id = 0;
function session(title: string, start: Date, hours = 1, more: Partial<Session> = {}): Session {
  return {
    event_id: ++id,
    day: start.toLocaleDateString("en-CA"),
    title,
    start: start.toISOString(),
    end: new Date(start.getTime() + hours * HOUR).toISOString(),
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

let campus: Session[];
let failing: boolean;
let reachEnd: (() => void) | undefined;

/** Tells the page that its end is near, once it waits for that. */
async function scrollToEnd() {
  await waitFor(() => expect(reachEnd).toBeDefined());
  act(() => reachEnd!());
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: at("2027-02-02", "10:00") });
  memory.clear();
  campus = [];
  failing = false;
  reachEnd = undefined;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        reachEnd = () => report([{ isIntersecting: true }]);
      }
      observe() {}
      disconnect() {
        reachEnd = undefined;
      }
    },
  );
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(api, "put").mockResolvedValue({});
  // Like the API: everything that touches the days asked for.
  vi.spyOn(api, "get").mockImplementation((path, config) => {
    if (path !== "/calendar/") return Promise.resolve({ data: [] });
    if (failing) return Promise.reject(new Error("500"));
    const { start, end } = config?.params as { start: string; end: string };
    const [from, to] = [at(start, "00:00"), at(end, "00:00")];
    const data = campus.filter((s) => new Date(s.start) < to && new Date(s.end) > from);
    return Promise.resolve({ data });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Calendar() {
  const { day, selected } = useCalendar();
  return (
    <p>
      Calendar: {day} {selected?.title}
    </p>
  );
}

const open = () =>
  render(
    <Providers>
      <EventsPage />
      <Calendar />
    </Providers>,
  );

/** The list as text: each heading with the titles under it. */
const list = () =>
  screen.getAllByRole("heading", { level: 2 }).map((heading) => [
    heading.textContent,
    ...within(heading.parentElement!)
      .queryAllByRole("button", { pressed: undefined, name: /^(?!Go)/ })
      .map((row) => row.textContent),
  ]);

const search = (term: string) =>
  fireEvent.change(screen.getByRole("searchbox", { name: "Search events" }), {
    target: { value: term },
  });

it("lists what is still to come on campus, day by day from today", async () => {
  campus = [
    session("Breakfast", at("2027-02-02", "08:00")),
    session("Tartan Tuesday", at("2027-02-02", "12:00"), 5, { location: "See TartanConnect" }),
    session("Workshop", at("2027-02-03", "18:30"), 1, { host: "SASC", location: "Virtual" }),
    session("15122 A", at("2027-02-03", "09:00"), 1, { kind: "class", section: "A" }),
    session("Pitch", at("2027-02-06", "17:00"), 1, { location: "DH 1211" }),
  ];
  open();

  await screen.findByText("Tartan Tuesday");
  expect(list()).toEqual([
    ["Today", "12 PMTartan TuesdayKGB"],
    ["Tomorrow", "6:30 PMWorkshopSASC, Virtual"],
    ["Sat, Feb 6", "5 PMPitchKGB, DH 1211"],
  ]);
});

it("says once what goes on for weeks, and until when", async () => {
  campus = [
    session("Merch sale", at("2026-09-04", "09:00"), 208 * 24),
    session("Lunch", at("2027-02-02", "12:00")),
    session("Hackathon", at("2027-02-05", "16:00"), 48),
    session("No classes", at("2027-02-08", "00:00"), 24, { all_day: true }),
    session("Late show", at("2027-03-01", "23:00"), 3),
  ];
  open();
  await screen.findByText("Lunch");
  await scrollToEnd();

  await screen.findByText(/more|Late show/);
  await waitFor(() => expect(list()).toHaveLength(5));
  expect(list()).toEqual([
    ["Today", "12 PMLunchKGB"],
    ["Going on now", "Merch saleKGBUntil Wed, Mar 31"],
    ["Fri, Feb 5", "4 PMHackathonKGBUntil Sun, Feb 7"],
    ["Mon, Feb 8", "All dayNo classesKGB"],
    ["Mon, Mar 1", "11 PMLate showKGB"],
  ]);
});

it("loads further days at the end of the list, without gaps or double rows", async () => {
  campus = Array.from({ length: 70 }, (_, i) =>
    session(`Night ${i}`, new Date(2027, 1, 2 + i, 23), 2),
  );
  open();
  await screen.findByText("Night 0");
  expect(screen.queryByText("Night 28")).not.toBeInTheDocument();

  await scrollToEnd();
  await screen.findByText("Night 28");
  await scrollToEnd();
  await screen.findByText("Night 69");

  expect(screen.getAllByText(/^Night/).map((title) => title.textContent)).toEqual(
    campus.map(({ title }) => title),
  );
});

it("ends where it stops looking", async () => {
  campus = [session("Carnival", at("2027-04-09", "12:00"))];
  open();
  for (let part = 1; part < 7; part++) {
    await scrollToEnd();
  }
  expect(await screen.findByText("Nothing more before Tue, Aug 17.")).toBeInTheDocument();
  expect(screen.getByText("Carnival")).toBeInTheDocument();
});

it("finds events months away by title, host and place, by the start of words", async () => {
  campus = [
    session("Start of term", at("2027-02-04", "12:00"), 1, { location: "See TartanConnect" }),
    session("Agap\u00e9 dinner", at("2027-02-05", "18:00"), 1, { host: "Men's Choir" }),
    session("Art show", at("2027-04-20", "12:00"), 1, { host: "KGB", location: "DH 1211" }),
  ];
  open();
  await screen.findByText("Start of term");

  search("art");
  expect(await screen.findByText("Art show")).toBeInTheDocument();
  expect(screen.queryByText("Start of term")).not.toBeInTheDocument();

  search("kgb dh show");
  expect(await screen.findByText("Art show")).toBeInTheDocument();
  search("agape mens");
  expect(await screen.findByText("Agap\u00e9 dinner")).toBeInTheDocument();

  search("tartanconnect");
  expect(
    await screen.findByText('No events before Tue, Aug 17 match "tartanconnect".'),
  ).toBeInTheDocument();
});

it("shows what overlaps, and goes", async () => {
  campus = [
    session("15122 A", at("2027-02-03", "12:00"), 1, {
      kind: "class",
      section: "A",
      host: "15-122 Imperative",
      host_id: 1,
      going: true,
    }),
    session("Talk", at("2027-02-03", "12:30")),
  ];
  open();
  const row = (await screen.findByText("Talk")).closest("li")!;
  expect(row).toHaveTextContent("Overlaps 15-122");

  fireEvent.click(within(row).getByRole("button", { name: "Go to Talk, Wed, Feb 3" }));
  expect(within(row).getByRole("button", { name: "Going to Talk, Wed, Feb 3" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(row).not.toHaveTextContent("Overlaps");
  await waitFor(() =>
    expect(api.put).toHaveBeenCalledWith("/calendar/going", {
      schedule_id: 1,
      changes: [{ event_id: campus[1]!.event_id, day: campus[1]!.day, going: true }],
    }),
  );
});

it("takes the calendar to an event that is opened", async () => {
  campus = [session("Pitch", at("2027-02-20", "17:00"))];
  open();
  fireEvent.click(await screen.findByText("Pitch"));
  expect(screen.getByText("Calendar: 2027-02-20 Pitch")).toBeInTheDocument();
});

it("offers another try when loading fails", async () => {
  failing = true;
  campus = [session("Pitch", at("2027-02-20", "17:00"))];
  open();
  const retry = await screen.findByRole("button", { name: "Try again" });
  failing = false;
  fireEvent.click(retry);
  expect(await screen.findByText("Pitch")).toBeInTheDocument();
});
