import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import Calendar from "../app/components/calendar/Calendar";
import EventPopover from "../app/components/EventPopover";
import { fetchSessions, saveGoing } from "../app/utils/api/calendar";
import { fetchEvent, fetchTagsForEvent } from "../app/utils/api/events";
import { getSchedule } from "../app/utils/api/schedules";
import { dayKey } from "../app/utils/days";
import type { EventType } from "../app/types/EventType";
import type { Session } from "../app/utils/session";
import { useLens } from "../context/CalendarContext";
import { Providers } from "./test-utils";

vi.mock("../app/utils/api/calendar");
vi.mock("../app/utils/api/events");
vi.mock("../app/utils/api/schedules");

const COURSE = "15-122 Principles of Imperative Computation";

function session(id: number, start: Date, more: Partial<Session> = {}): Session {
  return {
    event_id: id,
    day: dayKey(start),
    title: "Board Games",
    start: start.toISOString(),
    end: new Date(start.getTime() + 50 * 60_000).toISOString(),
    all_day: false,
    timezone: "America/New_York",
    location: "CUC",
    host_id: 9,
    host: "Board Game Club",
    kind: "event",
    repeats: "weekly",
    going: false,
    every: false,
    ...more,
  };
}

const section = (id: number, name: string, start: Date, going = false) =>
  session(id, start, {
    kind: "class",
    host_id: 1,
    host: COURSE,
    title: `15122 ${name}`,
    section: name,
    semester: "Spring_27",
    location: "Pittsburgh, Pennsylvania",
    going,
    every: going,
  });

// Friday, February 5.
const at = (hour: number, day = 5) => new Date(2027, 1, day, hour);
let sessions: Session[];

function Page({ lens = "courses" }: { lens?: Parameters<typeof useLens>[0] }) {
  useLens(lens);
  return (
    <>
      <Calendar />
      <EventPopover />
    </>
  );
}

function show(width = 1440, lens?: Parameters<typeof useLens>[0]) {
  window.innerWidth = width;
  render(
    <Providers>
      <Page lens={lens} />
    </Providers>,
  );
}

const block = (name: RegExp) => screen.findByRole("button", { name });

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 1, 2, 10) });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  sessions = [
    section(1, "B", at(10), true),
    section(2, "C", at(11)),
    section(3, "D", at(12)),
    session(4, at(12), { host_id: 7, host: "KGB", title: "Meeting", going: true, every: true }),
    session(5, at(18)),
  ];
  vi.mocked(getSchedule).mockResolvedValue({
    schedule_id: 1,
    courses: [{ org_id: 1, name: COURSE, terms: [] }],
    clubs: [{ org_id: 9, name: "Board Game Club" }],
  });
  vi.mocked(fetchSessions).mockImplementation(() => Promise.resolve(sessions));
  vi.mocked(saveGoing).mockResolvedValue({} as never);
  vi.mocked(fetchEvent).mockResolvedValue({ source_url: null } as unknown as EventType);
  vi.mocked(fetchTagsForEvent).mockResolvedValue([]);
});

it("shows what I go to and what the clubs I follow hold, and asks for a day more on both sides", async () => {
  show();
  expect(await block(/^15-122 B, Fri, Feb 5, .*, going$/)).toBeInTheDocument();
  expect(await block(/^Board Games, .*, not going$/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^15-122 C/ })).not.toBeInTheDocument();
  expect(fetchSessions).toHaveBeenLastCalledWith({
    schedule_id: 1,
    start: "2027-01-30",
    end: "2027-02-08",
    course_id: undefined,
  });
});

it("moves to another section for one week, then for every week", async () => {
  show();
  fireEvent.click(await block(/^15-122 B/));
  const card = await screen.findByRole("dialog", { name: "15-122 B" });
  expect(within(card).getByText("Every week")).toBeInTheDocument();
  expect(within(card).getByText("Room not listed yet")).toBeInTheDocument();
  // The one that fits comes first, and the other says why not.
  const times = within(card).getAllByRole("listitem");
  expect(times.map((time) => time.textContent)).toEqual([
    "Fri, 11:00 - 11:50 AMC",
    "Fri, 12:00 - 12:50 PMoverlaps KGBD",
  ]);

  // The answer after it has been saved.
  sessions = sessions.map((s) =>
    s.event_id < 3 ? { ...s, going: s.event_id === 2, every: s.event_id === 1 } : s,
  );
  fireEvent.click(within(times[0]!).getByRole("button"));
  const next = await screen.findByRole("dialog", { name: "15-122 C" });
  expect(within(next).getByText("This week")).toBeInTheDocument();
  expect(await block(/^15-122 B, .*, not going$/)).toBeInTheDocument();
  await waitFor(() =>
    expect(saveGoing).toHaveBeenLastCalledWith(1, [
      { event_id: 1, day: "2027-02-05", going: false },
      { event_id: 2, day: "2027-02-05", going: true },
    ]),
  );

  fireEvent.click(within(next).getByRole("button", { name: "Every week" }));
  await waitFor(() =>
    expect(saveGoing).toHaveBeenLastCalledWith(1, [{ event_id: 2, going: true }]),
  );
});

it("goes to a meeting, skips a week and stops", async () => {
  show();
  fireEvent.click(await block(/^Board Games/));
  const card = await screen.findByRole("dialog", { name: "Board Games" });
  const press = (name: string) => fireEvent.click(within(card).getByRole("button", { name }));
  const saved = (...changes: unknown[]) =>
    waitFor(() => expect(saveGoing).toHaveBeenLastCalledWith(1, changes));
  const answer = (going: boolean, every: boolean) => {
    sessions = sessions.map((s) => (s.event_id === 5 ? { ...s, going, every } : s));
  };

  answer(true, false);
  press("Go");
  await saved({ event_id: 5, day: "2027-02-05", going: true });
  answer(true, true);
  press("Every week");
  await saved({ event_id: 5, going: true });
  answer(false, true);
  press("Going");
  await saved({ event_id: 5, day: "2027-02-05", going: false });
  expect(within(card).getByText("Not this week")).toBeInTheDocument();
  answer(false, false);
  press("Stop going");
  await saved({ event_id: 5, going: false });
});

it("puts things back and says so when a change is not saved", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(saveGoing).mockRejectedValue(new Error("offline"));
  show();
  fireEvent.click(await block(/^Board Games/));
  fireEvent.click(await screen.findByRole("button", { name: "Go" }));

  expect(await screen.findByText("Could not save that")).toBeInTheDocument();
  expect(await block(/^Board Games, .*, not going$/)).toBeInTheDocument();
});

it("closes the card with Escape", async () => {
  show();
  const opener = await block(/^Board Games/);
  fireEvent.click(opener);
  await screen.findByRole("dialog");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(opener).toHaveFocus();
});

it("shows every section on the page of a course, and asks for one that is not followed", async () => {
  sessions = [section(2, "C", at(11)), section(3, "D", at(12))].map((s) => ({ ...s, host_id: 6 }));
  show(1440, { host: 6 });
  expect(await block(/^15-122 C/)).toBeInTheDocument();
  expect(fetchSessions).toHaveBeenLastCalledWith(expect.objectContaining({ course_id: 6 }));
});

it("goes from an empty week to the first day of classes", async () => {
  sessions = [];
  vi.mocked(getSchedule).mockResolvedValue({
    schedule_id: 1,
    courses: [
      {
        org_id: 1,
        name: COURSE,
        terms: [{ sections: [{ first_day: "2027-03-08" }] }] as never,
      },
    ],
    clubs: [],
  });
  show();
  expect(await screen.findByText(/Nothing this week/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Classes start Mon, Mar 8" }));
  expect(screen.getByRole("heading")).toHaveTextContent("March 2027");
});

it("shows a month, and opens a day of it", async () => {
  sessions = [8, 9, 10, 11, 12].map((hour, i) =>
    session(20 + i, at(hour), { title: `Event ${i}` }),
  );
  show();
  fireEvent.click(await screen.findByRole("button", { name: "month" }));
  fireEvent.click(await screen.findByRole("button", { name: "2 more" }));
  expect(screen.getByRole("group", { name: "Fri, Feb 5" })).toBeInTheDocument();
  expect(await block(/^Event 4/)).toBeInTheDocument();
});

it("shows one day and moves by week on phones", async () => {
  show(390);
  expect(await screen.findByText("Nothing today.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "week" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Next week" }));
  expect(screen.getByRole("button", { name: "Tue, Feb 9" })).toHaveAttribute(
    "aria-current",
    "date",
  );
});

it("names the month of the day it shows, not of its week", async () => {
  show();
  expect(screen.getByRole("heading")).toHaveTextContent("Jan - Feb 2027");
  fireEvent.click(await screen.findByRole("button", { name: "day" }));
  expect(screen.getByRole("heading")).toHaveTextContent("February 2027");
});

it("sends the day with a change to one date, also when it is not known to repeat", async () => {
  sessions = [session(5, at(18), { repeats: null })];
  show();
  fireEvent.click(await block(/^Board Games/));
  fireEvent.click(await screen.findByRole("button", { name: "Go" }));
  await waitFor(() =>
    expect(saveGoing).toHaveBeenLastCalledWith(1, [
      { event_id: 5, day: "2027-02-05", going: true },
    ]),
  );
});

it("shows an event of several days on each of them in a month", async () => {
  sessions = [
    session(30, new Date(2027, 1, 9), {
      title: "Carnival",
      all_day: true,
      end: new Date(2027, 1, 12).toISOString(),
    }),
  ];
  show();
  fireEvent.click(await screen.findByRole("button", { name: "month" }));
  expect(await screen.findAllByRole("button", { name: /^Carnival/ })).toHaveLength(3);
});

it("asks for a schedule before going somewhere without one", async () => {
  vi.mocked(getSchedule).mockResolvedValue({ courses: [], clubs: [] } as never);
  const create = vi.fn();
  window.addEventListener("createSchedule", create, { once: true });
  show(1440, "events");
  fireEvent.click(await block(/^Board Games/));
  fireEvent.click(await screen.findByRole("button", { name: "Go" }));
  expect(create).toHaveBeenCalledOnce();
  expect(saveGoing).not.toHaveBeenCalled();
});
