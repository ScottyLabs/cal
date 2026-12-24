import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CoursePage from "../app/(calendar)/courses/[number]/page";
import CoursesPage from "../app/(calendar)/courses/page";
import Calendar from "../app/components/calendar/Calendar";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { Session } from "../app/utils/session";
import type { ClassSection, Course, CourseSummary } from "../app/utils/types";
import { Providers } from "./test-utils";

// Before the imports, which make their date formats once.
vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));
vi.mock("next/navigation", () => ({ useParams: () => ({ number: "15-122" }) }));
vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
}));

const section = (name: string, hour: number): ClassSection => ({
  name,
  is_lecture: false,
  location: "Pittsburgh, Pennsylvania",
  event_timezone: "America/New_York",
  first_day: "2027-01-12",
  last_day: "2027-05-05",
  meetings: [
    {
      days: ["FR"],
      start_datetime: `2027-01-15T${hour}:00:00-05:00`,
      end_datetime: `2027-01-15T${hour}:50:00-05:00`,
    },
  ],
});
const sections = [section("A", 10), section("B", 11)];
const summary: CourseSummary = {
  org_id: 3,
  number: "15-122",
  name: "Principles of Imperative Computation",
  managed: false,
  source: "the Schedule of Classes",
  yours: false,
  claimed: false,
  last_offered: null,
  terms: [{ semester: "Spring_27", sections }],
  help: [],
};
const course: Course = {
  org_id: 3,
  name: "15-122 Principles of Imperative Computation",
  terms: [{ semester: "Spring_27", sections, chosen: ["B"], needs: null, missing: [] }],
};

const session = (id: number, start: string, rest: Partial<Session>): Session => ({
  event_id: id,
  day: start.slice(0, 10),
  title: "15122 A",
  start: `${start}:00-05:00`,
  end: `${start.slice(0, 11)}${Number(start.slice(11, 13)) + 1}:00:00-05:00`,
  all_day: false,
  timezone: "America/New_York",
  location: "Pittsburgh, Pennsylvania",
  host_id: 3,
  host: course.name,
  kind: "class",
  repeats: "weekly",
  going: false,
  every: false,
  semester: "Spring_27",
  ...rest,
});
const help = (id: number, start: string, rest: Partial<Session> = {}) =>
  session(id, start, {
    kind: "help",
    course_id: 3,
    title: "Office hours",
    location: "GHC 4301",
    ...rest,
  });

let followed: Course[];
let page: CourseSummary;
let sessions: Session[];
let catalog: { id: string; label: string }[];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-02-02T15:00:00Z"), toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  localStorage.clear();
  followed = [course];
  page = summary;
  sessions = [];
  catalog = [
    { id: "3", label: course.name },
    { id: "4", label: "15-150 Principles of Functional Programming" },
    { id: "5", label: "15-151 Mathematical Foundations" },
  ];
  vi.mocked(getSchedule).mockImplementation(() =>
    Promise.resolve({ schedule_id: 7, courses: followed, clubs: [] }),
  );
  vi.spyOn(api, "get")
    .mockReset()
    .mockImplementation((path, config) => {
      if (path === "/organizations/get_course_orgs") return Promise.resolve({ data: catalog });
      if (path === "/organizations/courses/15-122") return Promise.resolve({ data: page });
      if (path !== "/calendar/") return Promise.reject(new Error(path));
      // Like the API: a course that is not followed only when it is asked for.
      const { course_id } = config!.params as { course_id?: number };
      const isThere = followed.some(({ org_id }) => org_id === 3) || course_id === 3;
      return Promise.resolve({ data: isThere ? sessions : [] });
    });
  vi.spyOn(api, "post")
    .mockReset()
    .mockImplementation((path, body) => {
      const { org_id } = body as { org_id: number };
      if (path === "/users/add_org_to_schedule") {
        const { label } = catalog.find(({ id }) => id === String(org_id))!;
        const terms = course.terms.map((term) => ({
          ...term,
          chosen: [],
          needs: "section" as const,
        }));
        followed = [...followed, { org_id, name: label, terms }];
      }
      return Promise.resolve({ data: {} });
    });
});
afterEach(() => void vi.useRealTimers());

const show = (pane: React.ReactNode) =>
  render(
    <Providers>
      {pane}
      <Calendar />
    </Providers>,
  );
const openPage = async () => {
  show(<CoursePage />);
  await screen.findByRole("heading", { level: 1, name: /15-122/ });
};
const helpSection = () =>
  screen.getByRole("heading", { name: "Office hours and tutoring" }).closest("section")!;

it("lists the help of the coming seven days, with its time and place", async () => {
  sessions = [
    help(1, "2027-02-01T17:00"),
    help(2, "2027-02-02T17:00"),
    help(3, "2027-02-03T16:00", { location: "https://cmu.zoom.us/j/1?pwd=2", title: "SI" }),
    help(4, "2027-02-04T16:00", { course_id: 8, host_id: 8 }),
    help(5, "2027-02-09T17:00"),
  ];
  await openPage();
  await waitFor(() => expect(within(helpSection()).getAllByRole("listitem")).toHaveLength(2));
  expect(
    within(helpSection())
      .getAllByRole("listitem")
      .map((row) => row.textContent),
  ).toEqual([
    "Today5:00 - 6:00 PMOffice hours, GHC 4301Go",
    "Wed 34:00 - 5:00 PMSI, cmu.zoom.usGo",
  ]);
});

it("shows the first week of help before classes start, with dates", async () => {
  vi.setSystemTime(new Date("2026-12-24T15:00:00Z"));
  sessions = [
    help(1, "2027-01-13T17:00"),
    help(2, "2027-01-19T17:00"),
    help(3, "2027-01-20T17:00"),
  ];
  await openPage();
  await waitFor(() =>
    expect(within(helpSection()).getAllByText(/^(Wed|Tue), Jan/)).toHaveLength(2),
  );
  expect(within(helpSection()).getByText("Wed, Jan 13")).toBeInTheDocument();
});

it("says that no help is listed", async () => {
  await openPage();
  expect(await screen.findByText("None listed for this course")).toBeInTheDocument();
});

it("offers another try when the help does not load", async () => {
  const get = vi.mocked(api.get).getMockImplementation()!;
  vi.mocked(api.get).mockImplementation((path, config) =>
    path === "/calendar/" ? Promise.reject(new Error("500")) : get(path, config),
  );
  await openPage();
  expect(await screen.findByText("Could not load office hours.")).toBeInTheDocument();
  expect(screen.queryByText("None listed for this course")).not.toBeInTheDocument();
});

it("brings the calendar to the first week of class, and leaves a week with classes alone", async () => {
  vi.setSystemTime(new Date("2026-12-24T15:00:00Z"));
  await openPage();
  expect(await screen.findByRole("heading", { name: "January 2027" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  expect(screen.getByRole("heading", { name: "December 2026" })).toBeInTheDocument();
});

it("shows a section that is pointed at on the calendar", async () => {
  sessions = [
    session(1, "2027-02-05T10:00", { section: "A" }),
    session(2, "2027-02-05T11:00", { section: "B", going: true, every: true }),
  ];
  await openPage();
  const onCalendar = await screen.findByRole("button", { name: /^15-122 A, Fri/ });
  const button = screen.getByRole("button", { name: /^Section A/ });

  fireEvent.mouseEnter(button);
  expect(onCalendar).toHaveAttribute("data-pointed");
  fireEvent.mouseLeave(button);
  expect(onCalendar).not.toHaveAttribute("data-pointed");
});

it("shows the sections and help of a course that is not followed", async () => {
  followed = [];
  sessions = [session(1, "2027-02-05T10:00", { section: "A" }), help(2, "2027-02-03T16:00")];
  await openPage();
  expect(await screen.findByRole("button", { name: /^15-122 A, Fri/ })).toBeInTheDocument();
  expect(await within(helpSection()).findByText("Wed 3")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Follow 15-122" })).toBeInTheDocument();
});

it("says what is left to choose, and folds a long list of help", async () => {
  followed = [
    { ...course, terms: [{ ...course.terms[0]!, chosen: [], needs: "section" as const }] },
  ];
  sessions = Array.from({ length: 8 }, (_, i) => help(i, `2027-02-03T${10 + i}:00`));
  await openPage();
  expect(screen.getByText("Choose a section")).toBeInTheDocument();
  await waitFor(() => expect(within(helpSection()).getAllByText("Wed 3")).toHaveLength(6));
  fireEvent.click(screen.getByRole("button", { name: "2 more" }));
  expect(within(helpSection()).getAllByText("Wed 3")).toHaveLength(8);
});

it("says when a course without a current semester was last offered", async () => {
  page = { ...summary, terms: [], last_offered: "Fall_26" };
  await openPage();
  expect(screen.getByText("Last offered Fall 2026")).toBeInTheDocument();
  expect(screen.queryByText("Office hours and tutoring")).not.toBeInTheDocument();
});

it("says when a course does not exist, and offers another try when it fails to load", async () => {
  const error = (status: number) =>
    Object.assign(new Error(), { response: { status, statusText: "" } });
  vi.mocked(api.get).mockRejectedValue(error(404));
  const { unmount } = show(<CoursePage />);
  expect(await screen.findByText("Course not found")).toBeInTheDocument();
  unmount();

  vi.mocked(api.get).mockRejectedValue(error(500));
  show(<CoursePage />);
  expect(await screen.findByText("Could not load this course.")).toBeInTheDocument();
});

it("adds several courses in a row, and says which still need a section", async () => {
  show(<CoursesPage />);
  expect(await screen.findByRole("link", { name: /15-122.*Section B/ })).toBeInTheDocument();
  const search = screen.getByRole("combobox", { name: "Add a course" });
  expect(search).not.toHaveFocus();
  expect(api.get).not.toHaveBeenCalledWith("/organizations/get_course_orgs", expect.anything());

  search.focus();
  for (const number of ["15-150", "15-151"]) {
    fireEvent.change(search, { target: { value: number } });
    fireEvent.click(await screen.findByRole("option", { name: (name) => name.includes(number) }));
    const added = await screen.findByRole("link", { name: (name) => name.includes(number) });
    expect(added).toHaveTextContent("Choose a section");
    expect(added).toHaveAttribute("href", `/courses/${number}`);
    await waitFor(() => expect(search).toHaveValue(""));
    expect(search).toHaveFocus();
  }
  expect(screen.queryByRole("option")).not.toBeInTheDocument();
});

it("leaves the search with Escape, and does not add a course twice", async () => {
  show(<CoursesPage />);
  await screen.findByRole("link", { name: /15-122/ });
  const search = screen.getByRole("combobox");
  search.focus();
  fireEvent.change(search, { target: { value: "15122" } });
  expect(await screen.findByRole("option", { name: /Added$/ })).toBeInTheDocument();
  fireEvent.keyDown(search, { key: "Enter" });
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.keyDown(search, { key: "Escape" });
  expect(search).toHaveValue("");
  expect(screen.queryByRole("option")).not.toBeInTheDocument();
});
