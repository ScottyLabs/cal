import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import axios from "axios";
import type { EventInput } from "@fullcalendar/core";

import FirstSchedule from "../app/components/FirstSchedule";
import Home from "../app/page";
import { fetchEvents } from "../app/utils/api/events";
import { api } from "../app/utils/api/api";
import { createSchedule, getSchedule, getTerm } from "../app/utils/api/schedules";
import { ToastProvider } from "../context/ToastContext";
import { Providers } from "./test-utils";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

vi.mock("../app/components/Calendar", () => ({
  default: ({ events, date }: { events: EventInput[]; date?: string }) => (
    <div data-testid="calendar" data-date={date}>
      {events.map((event) => event.title).join()}
    </div>
  ),
}));
vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
  getTerm: vi.fn(),
  createSchedule: vi.fn(),
}));
vi.mock("../app/utils/api/events", () => ({ fetchEvents: vi.fn() }));

const NOW = new Date("2026-12-23T17:00:00Z");
const FIRST_CLASS = "2027-01-19T15:00:00.000Z";

const occurrence = (id: number, org_id: number, title: string, start: string) => ({
  id,
  event_id: id,
  org_id,
  category_id: org_id,
  title,
  start_datetime: start,
  end_datetime: start,
  event_timezone: "America/New_York",
  is_all_day: false,
});
const course = {
  org_id: 1,
  name: "15-122 Imperative",
  type: "COURSE",
  terms: [],
  categories: [{ id: 1, name: "Lectures" }],
  events: { Lectures: [occurrence(11, 1, "15122 Lec 1", FIRST_CLASS)] },
};
const origami = {
  org_id: 7,
  name: "Origami Club",
  type: "CLUB",
  categories: [{ id: 7, name: "Meetings" }],
  events: {
    Meetings: [{ ...occurrence(71, 7, "Folding", "2027-01-20T22:00:00.000Z"), event_id: 70 }],
  },
};
const empty = { courses: [], clubs: [] };
const mine = { ...empty, schedule_id: 5 };
let added: number[];

const show = () =>
  render(
    <ToastProvider>
      <Providers>
        <FirstSchedule />
        <Home />
      </Providers>
    </ToastProvider>,
  );
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  localStorage.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
  added = [];
  vi.spyOn(api, "post").mockImplementation((_, body) => {
    added.push(Number((body as { org_id: number }).org_id));
    return Promise.resolve({ data: {} });
  });
  vi.spyOn(api, "get").mockImplementation((path) =>
    Promise.resolve({
      data:
        {
          "/organizations/get_course_orgs": [{ id: 1, label: course.name }],
          "/organizations/org/1": course,
          "/organizations/org/7": origami,
        }[path] ?? [],
    }),
  );
  vi.mocked(getTerm).mockReset().mockResolvedValue({ name: "Spring 2027" });
  vi.mocked(createSchedule)
    .mockReset()
    .mockImplementation((name) => Promise.resolve({ id: 5, name }));
  // No schedule until one is asked for by id.
  vi.mocked(getSchedule)
    .mockReset()
    .mockImplementation((id) =>
      Promise.resolve(
        id
          ? ({
              ...mine,
              courses: [course].filter((org) => added.includes(org.org_id)),
              clubs: [origami].filter((org) => added.includes(org.org_id)),
            } as never)
          : empty,
      ),
    );
  vi.mocked(fetchEvents)
    .mockReset()
    .mockResolvedValue({
      total: 3,
      events: [
        { ...occurrence(70, 7, "Folding", "2027-01-20T22:00:00.000Z"), org: "Origami Club" },
        { ...occurrence(72, 7, "Paper sale", "2027-01-21T22:00:00.000Z"), org: "Origami Club" },
        { ...occurrence(80, 8, "Blitz", "2027-01-22T22:00:00.000Z"), org: "Chess Club" },
      ] as never,
    });
});

it("gives a new user one schedule named after the term, and starts the setup", async () => {
  show();
  await heading("Add your courses");
  expect(createSchedule).toHaveBeenCalledExactlyOnceWith("Spring 2027");
});

it("never shows for someone who has a schedule, even an empty one", async () => {
  vi.mocked(getSchedule).mockResolvedValue(mine);
  show();
  await waitFor(() => expect(screen.getByRole("button", { name: "Add a course" })).toBeEnabled());
  expect(screen.queryByRole("button", { name: "Skip setup" })).not.toBeInTheDocument();
  expect(createSchedule).not.toHaveBeenCalled();
});

it("makes no schedule when the current one failed to load", async () => {
  vi.mocked(getSchedule).mockRejectedValue(new Error("500"));
  show();
  await screen.findByText("Your schedule did not load.");
  expect(getTerm).not.toHaveBeenCalled();
});

it("leaves creating a schedule to the person when it fails", async () => {
  vi.mocked(createSchedule).mockRejectedValue(new Error("500"));
  show();
  expect(await screen.findByRole("button", { name: "Create schedule" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Skip setup" })).not.toBeInTheDocument();
});

it("stays away once skipped, even after the last schedule is deleted", async () => {
  const { unmount } = show();
  await heading("Add your courses");
  press("Skip setup");
  expect(await screen.findByRole("button", { name: "Add a course" })).toBeInTheDocument();
  unmount();

  localStorage.removeItem("scheduleId");
  show();
  await waitFor(() => expect(createSchedule).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByRole("button", { name: "Add a course" })).toBeEnabled());
  expect(screen.queryByRole("button", { name: "Skip setup" })).not.toBeInTheDocument();
});

it("goes on where it was after a reload, and ends with Not now", async () => {
  const { unmount } = show();
  await heading("Add your courses");
  press("Next");
  press("Next");
  await heading("Use it with Google Calendar");
  unmount();

  vi.mocked(getSchedule).mockResolvedValue(mine);
  show();
  await heading("Use it with Google Calendar");
  press("Not now");
  expect(await screen.findByRole("button", { name: "Add a course" })).toBeInTheDocument();
});

it("moves the calendar to the first class of an added course and keeps it there at the end", async () => {
  show();
  await heading("Add your courses");
  await waitFor(() => expect(getSchedule).toHaveBeenLastCalledWith(5));
  fireEvent.change(await screen.findByRole("combobox"), { target: { value: "15122" } });
  fireEvent.click(await screen.findByRole("option", { name: /15-122/ }));

  const calendar = screen.getByTestId("calendar");
  await waitFor(() => expect(calendar).toHaveTextContent("15-122 Lec 1"));
  expect(calendar).toHaveAttribute("data-date", FIRST_CLASS);

  press("Skip setup");
  expect(screen.getByTestId("calendar")).toHaveAttribute("data-date", FIRST_CLASS);
});

it("moves the calendar once the section of an added course is chosen", async () => {
  const section = (name: string) => ({
    name,
    is_lecture: false,
    location: "Pittsburgh, Pennsylvania",
    event_timezone: "America/New_York",
    first_day: "2027-01-19",
    last_day: "2027-04-30",
    meetings: [],
  });
  const undecided = {
    ...course,
    events: {},
    terms: [
      {
        semester: "Spring_27",
        sections: [section("A"), section("B")],
        chosen: [],
        needs: "section",
        missing: [],
      },
    ],
  };
  let chosen = false;
  vi.spyOn(api, "put").mockImplementation(() => {
    chosen = true;
    return Promise.resolve({ data: {} });
  });
  vi.mocked(getSchedule).mockImplementation((id) =>
    Promise.resolve(id ? ({ ...mine, courses: [chosen ? course : undecided] } as never) : empty),
  );
  show();

  const picker = await screen.findByRole("button", { name: /Choose section$/ });
  const calendar = screen.getByTestId("calendar");
  expect(calendar).not.toHaveAttribute("data-date");
  fireEvent.click(picker);
  fireEvent.click(await screen.findByRole("option", { name: /^A/ }));
  await waitFor(() => expect(calendar).toHaveAttribute("data-date", FIRST_CLASS));
});

it("suggests each club once, with its next event on the calendar before it is added", async () => {
  show();
  await heading("Add your courses");
  await waitFor(() => expect(getSchedule).toHaveBeenLastCalledWith(5));
  press("Next");

  const add = await screen.findByRole("button", { name: "Add Origami Club" });
  expect(fetchEvents).toHaveBeenLastCalledWith(
    expect.objectContaining({ event_type: "CLUB", start_date: "2026-12-23" }),
    expect.anything(),
  );
  const row = add.closest("li")!;
  expect(within(row).getByText("Folding")).toBeInTheDocument();
  expect(screen.queryByText("Paper sale")).not.toBeInTheDocument();
  const calendar = screen.getByTestId("calendar");
  expect(calendar).toHaveTextContent("Folding,Blitz");

  fireEvent.click(add);
  expect(await screen.findByRole("button", { name: "Remove Origami Club" })).toBeInTheDocument();
  await waitFor(() => expect(calendar.textContent!.split("Folding")).toHaveLength(2));
  press("Next");
  await heading("Use it with Google Calendar");
  expect(calendar).toHaveTextContent(/^Folding$/);
});

it("offers another try when the clubs do not load", async () => {
  vi.mocked(fetchEvents).mockRejectedValueOnce(new Error("500"));
  show();
  await heading("Add your courses");
  press("Next");
  await screen.findByText("The clubs did not load.");
  press("Try again");
  expect(await screen.findByRole("button", { name: "Add Chess Club" })).toBeInTheDocument();
});
