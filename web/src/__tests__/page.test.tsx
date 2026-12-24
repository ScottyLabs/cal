import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { EventInput } from "@fullcalendar/core";
import axios from "axios";
import Home from "../app/page";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { CoursesClubsResponse, CourseTerm } from "../app/utils/types";
import { useUser } from "../context/UserContext";
import { Providers } from "./test-utils";

vi.mock("../app/components/Calendar", () => ({
  default: ({ events }: { events: EventInput[] }) => (
    <div data-testid="calendar">{events.map((event) => event.title).join()}</div>
  ),
}));

vi.mock("../app/utils/api/schedules", () => ({ getSchedule: vi.fn() }));

// jsdom has none, and menus measure themselves.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const occurrence = (id: number, org_id: number, title: string, year = 2099) => ({
  id,
  event_id: id,
  org_id,
  title,
  location: "DH 1211",
  start_datetime: `${year}-01-19T22:00:00+00:00`,
  end_datetime: `${year}-01-19T23:00:00+00:00`,
  event_timezone: "America/New_York",
  is_all_day: false,
});

// Like the API: every course has categories, some without events.
const course = (id: number, name: string) => ({
  org_id: id,
  name,
  type: "COURSE",
  categories: [
    { id: id * 10, name: "Lectures" },
    { id: id * 10 + 1, name: "Recitations" },
    { id: id * 10 + 2, name: "Exams" },
  ],
  events: {
    Lectures: [occurrence(id * 10, id, `${name} lecture`)],
    Recitations: [occurrence(id * 10 + 1, id, `${name} recitation`)],
    Exams: [],
  },
  terms: [] as CourseTerm[],
});
const imperative = course(1, "15-122 Imperative Computation");
const matrices = course(2, "21-241 Matrices");
const catalog = [imperative, matrices, course(3, "76-101 Interpretation")];

const schedule = (courses: object[], schedule_id = 1) =>
  ({ schedule_id, courses, clubs: [] }) as unknown as CoursesClubsResponse;

const calendar = () => screen.getByTestId("calendar");
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const checkbox = (name: string | RegExp) => screen.findByRole("checkbox", { name });

function Switcher() {
  const { setCurrentScheduleId } = useUser();
  return [1, 2].map((id) => (
    <button key={id} onClick={() => setCurrentScheduleId(id)}>{`schedule ${id}`}</button>
  ));
}

const open = () =>
  render(
    <Providers>
      <Home />
      <Switcher />
    </Providers>,
  );

async function remove(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: `More options for ${name}` }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Remove" }));
}

function search(query: string) {
  const input = screen.getByRole("combobox", { name: "Search courses" });
  fireEvent.change(input, { target: { value: query } });
  return input;
}

describe("Home page", () => {
  const post = vi.spyOn(api, "post");
  const get = vi.spyOn(api, "get");
  // What the server has in the schedule.
  let taken: ReturnType<typeof course>[];
  const respond: typeof api.post = (path, body) => {
    const { org_id } = body as { org_id: number };
    taken = taken.filter((org) => org.org_id !== org_id);
    if (path.includes("add_org")) taken.push(catalog.find((org) => org.org_id === org_id)!);
    return Promise.resolve({ data: {} }) as never;
  };

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
    taken = [imperative];
    post.mockReset().mockImplementation(respond);
    get.mockReset().mockResolvedValue({
      data: catalog.map(({ org_id, name }) => ({ id: org_id, label: name })),
    });
    vi.mocked(getSchedule)
      .mockReset()
      .mockImplementation(() => Promise.resolve(schedule([...taken])));
  });

  it("keeps the calendar and headings in place while the schedule loads", async () => {
    const { container } = open();
    expect(calendar()).toBeEmptyDOMElement();
    expect(screen.getByRole("heading", { name: "Courses" })).toBeInTheDocument();
    expect(container.querySelector(".animate-pulse")).toBeInTheDocument();

    expect(await screen.findByRole("link", { name: /15-122/ })).toHaveAttribute(
      "href",
      "/courses/15-122",
    );
    expect(container.querySelector(".animate-pulse")).not.toBeInTheDocument();
  });

  it("adds several courses in a row with the keyboard, loading the list once", async () => {
    open();
    await checkbox(/15-122/);
    expect(get).not.toHaveBeenCalled();

    fireEvent.click(button("Add a course"));
    search("21241");
    await screen.findByRole("option", { name: /21-241/ });
    fireEvent.keyDown(search("21241"), { key: "Enter" });
    fireEvent.keyDown(search("interp"), { key: "Enter" });

    await checkbox(/21-241/);
    await checkbox(/76-101/);
    expect(calendar()).toHaveTextContent("21-241 Matrices lecture");
    expect(calendar()).toHaveTextContent("76-101 Interpretation lecture");
    expect(post.mock.calls.map(([, body]) => body)).toEqual([
      { schedule_id: 1, org_id: 2 },
      { schedule_id: 1, org_id: 3 },
    ]);

    // Arrows move between matches; one that is in the schedule is not added again.
    const input = search("1");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getAllByRole("option").map((option) => option.ariaSelected)).toEqual([
      "false",
      "true",
      "false",
    ]);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(post).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    fireEvent.click(button("Add a course"));
    search("15");
    await screen.findByRole("option", { name: /15-122/ });
    expect(get.mock.calls.filter(([path]) => path.endsWith("get_course_orgs"))).toHaveLength(1);
  });

  it("asks for a section instead of saying that the course has no events", async () => {
    const section = {
      name: "A",
      is_lecture: false,
      location: "Pittsburgh, Pennsylvania",
      event_timezone: "America/New_York",
      first_day: "2099-01-12",
      last_day: "2099-04-24",
      meetings: [],
    };
    const spring: CourseTerm = {
      semester: "Spring_99",
      sections: [section, { ...section, name: "B" }],
      chosen: [],
      needs: "section",
      missing: [],
    };
    taken = [
      { ...matrices, events: { Lectures: [], Recitations: [], Exams: [] }, terms: [spring] },
    ];
    open();
    expect(await screen.findByRole("button", { name: /Choose section/ })).toBeInTheDocument();
    expect(screen.queryByText("No events yet")).not.toBeInTheDocument();
  });

  it("removes a course at once and puts it back in its place on undo", async () => {
    taken = [imperative, matrices];
    let removed: () => void = () => undefined;
    post.mockImplementationOnce(
      (path, body) => new Promise((done) => (removed = () => done(respond(path, body) as never))),
    );
    open();
    await remove("15-122");
    expect(calendar()).not.toHaveTextContent("15-122");

    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(calendar()).toHaveTextContent("15-122 Imperative Computation lecture");
    expect(
      screen.getAllByRole("link", { name: /-/ }).map((link) => link.textContent?.slice(0, 6)),
    ).toEqual(["15-122", "21-241"]);

    // The server hears about the undo only after it has removed the course.
    expect(post).toHaveBeenCalledTimes(1);
    await act(async () => removed());
    expect(post.mock.calls.map(([path]) => path)).toEqual([
      "/users/remove_org_from_schedule",
      "/users/add_org_to_schedule",
    ]);
  });

  it("undoes a removal after another course was added", async () => {
    open();
    await remove("15-122");
    const undo = await screen.findByRole("button", { name: "Undo" });
    fireEvent.click(button("Add a course"));
    search("matrices");
    fireEvent.click(await screen.findByRole("option", { name: /21-241/ }));
    await checkbox(/21-241/);

    fireEvent.click(undo);
    expect(await checkbox(/15-122/)).toBeChecked();
    expect(calendar()).toHaveTextContent("21-241");
  });

  it("shows the events of a course that was hidden, removed and added again", async () => {
    open();
    fireEvent.click(await checkbox(/15-122/));
    expect(calendar()).toBeEmptyDOMElement();
    await remove("15-122");

    fireEvent.click(button("Add a course"));
    search("15122");
    fireEvent.click(await screen.findByRole("option", { name: /15-122/ }));
    expect(await checkbox(/15-122/)).toBeChecked();
    expect(calendar()).toHaveTextContent("15-122 Imperative Computation lecture");
  });

  it("puts a course back and says so when removing it fails", async () => {
    open();
    await checkbox(/15-122/);
    post.mockRejectedValue(new Error("500"));
    await remove("15-122");

    expect(await screen.findByText("Could not remove 15-122")).toBeInTheDocument();
    expect(calendar()).toHaveTextContent("15-122 Imperative Computation lecture");
  });

  it("offers another try when adding fails", async () => {
    open();
    await checkbox(/15-122/);
    post.mockRejectedValueOnce(new Error("500"));
    fireEvent.click(button("Add a course"));
    search("matrices");
    fireEvent.click(await screen.findByRole("option", { name: /21-241/ }));

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await checkbox(/21-241/)).toBeChecked();
  });

  it("offers only the kinds of events a course has, and hides them one by one", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Kinds of events in 15-122" }));
    expect(screen.queryByRole("checkbox", { name: "Exams" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Lectures" }));
    expect(calendar()).toHaveTextContent(/^15-122 Imperative Computation recitation$/);
    expect(await checkbox(/15-122/)).toBePartiallyChecked();
  });

  it("remembers what is hidden, but shows categories that are new", async () => {
    const { unmount } = open();
    fireEvent.click(await checkbox(/15-122/));
    unmount();

    const grown = {
      ...imperative,
      categories: [...imperative.categories, { id: 99, name: "Office hours" }],
      events: { ...imperative.events, "Office hours": [occurrence(99, 1, "OH")] },
    };
    vi.mocked(getSchedule).mockResolvedValue(schedule([grown]));
    open();
    await checkbox(/15-122/);
    expect(calendar()).toHaveTextContent(/^OH$/);
  });

  it("shows the schedule that was chosen last, whichever answer comes first", async () => {
    let answerSecond: (response: CoursesClubsResponse) => void = () => undefined;
    vi.mocked(getSchedule).mockImplementation((id) =>
      id === 2
        ? new Promise((resolve) => (answerSecond = resolve))
        : Promise.resolve(schedule([imperative])),
    );
    open();
    await checkbox(/15-122/);
    fireEvent.click(button("schedule 2"));
    expect(calendar()).toBeEmptyDOMElement();
    fireEvent.click(button("schedule 1"));
    await checkbox(/15-122/);
    await act(async () => answerSecond(schedule([matrices], 2)));
    expect(calendar()).toHaveTextContent("15-122");
    expect(calendar()).not.toHaveTextContent("21-241");
  });

  it("opens the chosen schedule after a reload, or the first when it is gone", async () => {
    const { unmount } = open();
    await checkbox(/15-122/);
    fireEvent.click(button("schedule 2"));
    await waitFor(() => expect(getSchedule).toHaveBeenLastCalledWith(2));
    unmount();

    vi.mocked(getSchedule).mockImplementation((id) =>
      Promise.resolve(id === 2 ? { courses: [], clubs: [] } : schedule([imperative])),
    );
    open();
    await checkbox(/15-122/);
    expect(vi.mocked(getSchedule).mock.calls.slice(-2)).toEqual([[2], []]);
  });

  it("says when the schedule did not load instead of asking for a new one", async () => {
    vi.mocked(getSchedule).mockRejectedValueOnce(new Error("500"));
    open();
    const alert = await screen.findByRole("alert");
    expect(screen.queryByText("Create schedule")).not.toBeInTheDocument();

    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await checkbox(/15-122/)).toBeChecked();
  });

  it("lists the next time of each added event, and removes one with undo", async () => {
    const saved = [
      { ...occurrence(7, 4, "Folding", 2098), id: 71, org: "Origami Club" },
      { ...occurrence(7, 4, "Folding"), id: 72, org: "Origami Club" },
      { ...occurrence(8, 5, "Orientation", 2020), org: "Chess Club" },
    ];
    vi.spyOn(axios, "get").mockImplementation((url) =>
      Promise.resolve({ data: url.endsWith("occurrences") ? saved : [7, 8] }),
    );
    vi.spyOn(axios, "delete").mockResolvedValue({ data: {} });
    vi.spyOn(axios, "post").mockResolvedValue({ data: { occurrences: saved.slice(0, 2) } });
    open();

    const events = screen.getByRole("region", { name: "Events" });
    expect(await within(events).findAllByRole("listitem")).toHaveLength(1);
    expect(events).toHaveTextContent("Sun, Jan 19, 5:00 - 6:00 PM");
    expect(within(events).getByRole("link", { name: "Origami Club" })).toHaveAttribute(
      "href",
      "/orgs/4",
    );

    fireEvent.click(button("Remove Folding"));
    expect(events).toHaveTextContent("Events you add in Explore show up here.");
    fireEvent.click(button("Undo"));
    expect(within(events).getByRole("button", { name: "Folding" })).toBeInTheDocument();
    await waitFor(() => expect(axios.post).toHaveBeenCalled());
  });
});
