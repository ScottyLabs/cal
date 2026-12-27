import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CourseView from "../app/components/host/CourseView";
import { api, ApiError } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { Change, Session } from "../app/utils/session";
import type { Course, CourseSummary, FinalExam } from "../app/utils/types";
import { useAuth } from "../context/AuthContext";
import { useCalendar } from "../context/CalendarContext";
import { courseOf, meets, section, session, term } from "./hosts";
import Providers from "../app/components/frame/Providers";

vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));
vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
}));

const sections = [
  section("Lec 1", [meets(["TU", "TH"], "09:00", "10:00")]),
  section("Lec 2", [meets(["TU", "TH"], "11:00", "12:00")]),
];
const summary = courseOf({
  terms: [{ semester: "Spring_27", sections }],
  help: [
    {
      title: "Office hours",
      days: ["MO", "TH"],
      start: "17:00",
      end: "20:00",
      timezone: "America/New_York",
      location: "GHC 4301",
    },
    {
      title: "Tutoring",
      days: ["SU"],
      start: "14:00",
      end: "16:00",
      timezone: "America/New_York",
      location: "Remote",
    },
  ],
});
const course: Course = {
  org_id: 3,
  name: "15-122 Principles of Imperative Computation",
  terms: [term(sections, { chosen: ["Lec 2"] })],
};
const help = (id: number, start: string, rest: Partial<Session> = {}) =>
  session(id, start, {
    kind: "help",
    course_id: 3,
    title: "Office hours",
    location: "GHC 4301",
    ...rest,
  });
const lecture = (id: number, start: string, name: string, going = false) =>
  session(id, start, { section: name, going, every: going });

// oxlint-disable-next-line react-hooks/rules-of-hooks -- a mock, the same everywhere
const auth = useAuth() as { isSignedIn: boolean; signIn: () => void };
const put = vi.spyOn(api, "put");
let followed: Course[];
let page: CourseSummary | Error;
let sessions: Session[];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-02-01T15:00:00Z"), toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  window.innerWidth = 1440;
  auth.isSignedIn = true;
  followed = [course];
  page = summary;
  sessions = [];
  // Remembers what the person goes to, like the API.
  put.mockReset().mockImplementation((_, body) => {
    const { changes = [] } = body as { changes?: Change[] };
    sessions = sessions.map((other) => {
      const change = changes.find(
        ({ event_id, day }) => event_id === other.event_id && day === other.day,
      );
      return change ? { ...other, going: change.going } : other;
    });
    return Promise.resolve({ data: {} });
  });
  vi.mocked(getSchedule)
    .mockReset()
    .mockImplementation(() => Promise.resolve({ schedule_id: 7, courses: followed, clubs: [] }));
  vi.spyOn(api, "get")
    .mockReset()
    .mockImplementation((path) => {
      if (path === "/courses/15-122") {
        return page instanceof Error ? Promise.reject(page) : Promise.resolve({ data: page });
      }
      if (path === "/calendar") return Promise.resolve({ data: sessions });
      return Promise.reject(new Error(path));
    });
});
afterEach(() => {
  auth.isSignedIn = true;
  vi.useRealTimers();
});

const Day = () => <output data-testid="day">{useCalendar().day}</output>;
const show = (props: Partial<Parameters<typeof CourseView>[0]> = {}) =>
  render(
    <Providers>
      <Boundary>
        <CourseView number="15-122" size="panel" {...props} />
      </Boundary>
      <Day />
    </Providers>,
  );
/** What Next does with an error of a page. */
class Boundary extends Component<{ children: ReactNode }> {
  state = { error: "" };
  static getDerivedStateFromError = ({ message }: Error) => ({ error: message });
  render() {
    return this.state.error || this.props.children;
  }
}
const title = () => screen.findByText("Principles of Imperative Computation");
const part = (name: string) =>
  screen.findByRole("heading", { name }).then((heading) => heading.closest("section")!);

it.each(["panel", "page"] as const)("says all of a course in a %s", async (size) => {
  show({ size });
  await title();
  expect(screen.getByRole("heading", { level: 1, name: "15-122" })).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Following 15-122" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Lecture 1/ })).toBeInTheDocument();
  const comma = size === "page" ? "," : "";
  const about = (name: string) => screen.getByRole("heading", { name }).parentElement;
  expect(about("Office hours")).toHaveTextContent(
    `Mon${comma} 5 - 8 PMThu${comma} 5 - 8 PMGHC 4301`,
  );
  expect(about("Tutoring")).toHaveTextContent(`Sun${comma} 2 - 4 PM`);
  expect(screen.getByText("Source: Schedule of Classes")).toBeInTheDocument();
});

it("leads from the panel to the page, and back to the calendar", async () => {
  const { unmount } = show();
  expect(await screen.findByRole("link", { name: "View course page" })).toHaveAttribute(
    "href",
    "/courses/15-122",
  );
  unmount();
  show({ size: "page" });
  await title();
  expect(screen.getByRole("link", { name: "Show on calendar" })).toHaveAttribute(
    "href",
    "/?open=15-122",
  );
  expect(screen.getByRole("link", { name: "Courses" })).toHaveAttribute("href", "/courses");
});

it("lists the next office hours when none repeat, to go to one", async () => {
  page = { ...summary, help: [] };
  sessions = [
    help(1, "2027-01-31T17:00"),
    help(2, "2027-02-02T17:00"),
    help(3, "2027-02-03T16:00", { title: "15-122 Review" }),
    help(4, "2027-02-04T16:00", { course_id: 8, host_id: 8 }),
  ];
  show();
  const next = await part("Upcoming office hours");
  expect(
    within(next)
      .getAllByRole("listitem")
      .map((row) => row.textContent),
  ).toEqual(["Tue\n25 - 6 PMOffice hours, GHC 4301Go", "Wed\n34 - 5 PMReview, GHC 4301Go"]);
  fireEvent.click(within(next).getByRole("button", { name: "Go to 5 - 6 PM, Tue, Feb 2" }));
  await waitFor(() => expect(put).toHaveBeenCalled());
  expect((put.mock.calls[0]![1] as { changes: unknown }).changes).toEqual([
    { event_id: 2, day: "2027-02-02", going: true },
  ]);
});

it("folds many office hours", async () => {
  page = { ...summary, help: [] };
  sessions = Array.from({ length: 6 }, (_, i) => help(i, `2027-02-03T${10 + i}:00`));
  show();
  const next = await part("Upcoming office hours");
  expect(within(next).getAllByRole("listitem")).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: "2 more" }));
  expect(within(next).getAllByRole("listitem")).toHaveLength(6);
});

it("goes to another section for one week, instead of the own one", async () => {
  sessions = [
    lecture(11, "2027-02-02T09:00", "Lec 1"),
    lecture(12, "2027-02-02T11:00", "Lec 2", true),
    lecture(11, "2027-02-04T09:00", "Lec 1"),
    lecture(12, "2027-02-04T11:00", "Lec 2", true),
  ];
  show({ event: 11, day: "2027-02-04" });
  expect(await screen.findByText("Instead of Lecture 2, Thu, Feb 4, 11 AM")).toBeInTheDocument();
  expect(screen.getByText("You're free")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Following 15-122" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Switch for this week" }));
  const going = await screen.findByRole("button", { name: "Going" });
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  fireEvent.click(going);
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
  expect(put.mock.calls.map(([, body]) => (body as { changes: unknown }).changes)).toEqual([
    [
      { event_id: 12, day: "2027-02-04", going: false },
      { event_id: 11, day: "2027-02-04", going: true },
    ],
    [
      { event_id: 11, day: "2027-02-04", going: false },
      { event_id: 12, day: "2027-02-04", going: true },
    ],
  ]);
});

it("goes back to the own section after a week in another one", async () => {
  const [other, own] = [
    lecture(11, "2027-02-04T09:00", "Lec 1"),
    lecture(12, "2027-02-04T11:00", "Lec 2", true),
  ];
  sessions = [
    { ...other, going: true },
    { ...own, going: false },
  ];
  show({ event: 12, day: "2027-02-04" });
  fireEvent.click(await screen.findByRole("button", { name: "Switch for this week" }));
  await waitFor(() => expect(put).toHaveBeenCalled());
  expect((put.mock.calls[0]![1] as { changes: unknown }).changes).toEqual([
    { event_id: 11, day: "2027-02-04", going: false },
    { event_id: 12, day: "2027-02-04", going: true },
  ]);
});

it("draws the building of a class", async () => {
  sessions = [{ ...lecture(11, "2027-02-04T09:00", "Lec 1"), location: "DH 2210" }];
  show({ event: 11, day: "2027-02-04" });
  expect(await screen.findByText("Doherty Hall, floor 2")).toBeInTheDocument();
  expect(document.querySelector<SVGPathElement>('[data-building="DH"]')!.style.fill).not.toBe("");
  expect(screen.getByRole("link", { name: "Directions to DH 2210" })).toBeInTheDocument();
});

it("says what a class overlaps, and offers it as the section where there is none", async () => {
  followed = [{ ...course, terms: [term(sections, { needs: "lecture" })] }];
  sessions = [
    lecture(11, "2027-02-04T09:00", "Lec 1"),
    session(20, "2027-02-04T09:00", {
      host_id: 9,
      host: "21-241 Matrices",
      section: "A",
      going: true,
    }),
  ];
  show({ event: 11, day: "2027-02-04" });
  expect(await screen.findByText("Overlaps 21-241 A")).toBeInTheDocument();
  // Where only the campus is known, there is nothing to draw.
  expect(document.querySelector("[data-building]")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Choose this section" }));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/schedules/7/organizations/3/section", {
      semester: "Spring_27",
      section: "Lec 1",
    }),
  );
});

it("brings the calendar to the first week of class, but not beside a page or on a phone", async () => {
  vi.setSystemTime(new Date("2026-12-24T15:00:00Z"));
  const { unmount } = show();
  await waitFor(() => expect(screen.getByTestId("day")).toHaveTextContent("2027-01-12"));
  unmount();

  window.innerWidth = 390;
  show();
  await title();
  expect(screen.getByTestId("day")).toHaveTextContent("2026-12-24");
});

it("says when a course without a current semester was last offered", async () => {
  page = courseOf({ last_offered: "Fall_26" });
  show();
  expect(
    await screen.findByText("Not offered this semester. Last offered Fall 2026."),
  ).toBeInTheDocument();
});

it("says when no office hours are listed", async () => {
  page = { ...summary, help: [] };
  show();
  expect(await screen.findByText("Not posted yet")).toBeInTheDocument();
});

it("says that a course does not exist, and the page is not found", async () => {
  page = new ApiError(404);
  const { unmount } = show();
  expect(await screen.findByText("Course not found")).toBeInTheDocument();
  unmount();

  show({ size: "page" });
  expect(await screen.findByText("NEXT_NOT_FOUND")).toBeInTheDocument();
});

it("offers another try when the course does not load", async () => {
  page = new ApiError(500);
  show();
  const again = await screen.findByRole("button", { name: "Try again" });
  page = summary;
  fireEvent.click(again);
  await title();
});

it("shows a page to someone who is not signed in, with only the public request", async () => {
  auth.isSignedIn = false;
  show({ size: "page" });
  await title();
  expect(vi.mocked(api.get).mock.calls.map(([path]) => path)).toEqual(["/courses/15-122"]);
  expect(getSchedule).not.toHaveBeenCalled();
  expect(screen.queryByRole("link", { name: "Show on calendar" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Follow 15-122" }));
  expect(auth.signIn).toHaveBeenCalled();
});

const about = {
  units: "12 units",
  description: "This course teaches imperative programming.",
  prerequisites: "15-112 or 02-120",
  corequisites: "21-127",
  known: ["15-112"],
};

it.each(["panel", "page"] as const)("says what a course is about in a %s", async (size) => {
  page = { ...summary, about, website: "https://www.cs.cmu.edu/~15122/" };
  show({ size });
  const said = await part("About");
  expect(said).toHaveTextContent(
    "AboutThis course teaches imperative programming.12 unitsPrerequisites: 15-112 or 02-120Corequisites: 21-127Course websiteView on CMU Courses",
  );
  expect(
    within(said)
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]),
  ).toEqual([
    // 02-120 and 21-127 have no page here.
    ["15-112", "/courses/15-112"],
    ["Course website", "https://www.cs.cmu.edu/~15122/"],
    ["View on CMU Courses", "https://cmucourses.com/course/15-122"],
  ]);
});

it("says only what is known about a course", async () => {
  const nothing = { description: "", prerequisites: "", corequisites: "", known: [] };
  page = { ...summary, about: { ...nothing, units: "9 units" } };
  const { unmount } = show();
  expect(await part("About")).toHaveTextContent(/^About9 unitsView on CMU Courses$/);
  unmount();
  page = summary;
  show();
  await title();
  expect(screen.queryByRole("heading", { name: "About" })).not.toBeInTheDocument();
});

const exam = (of: string[], start: string, room: string | null): FinalExam => ({
  semester: "Spring_27",
  campus: "Pittsburgh, Pennsylvania",
  sections: of,
  start: `${start}:00-04:00`,
  end: new Date(Date.parse(`${start}:00-04:00`) + 3 * 3600_000).toISOString(),
  room,
});
const examFact = () => screen.getByRole("heading", { name: "Final exam" }).parentElement;

it.each(["panel", "page"] as const)("has the final exam of the person in a %s", async (size) => {
  page = {
    ...summary,
    exams: [
      exam(["Lec 1"], "2027-05-03T13:00", "DH 2210"),
      exam(["Lec 2"], "2027-05-03T13:00", "TEP 1403"),
      { ...exam([], "2027-05-04T13:00", null), campus: "Doha, Qatar" },
    ],
  };
  show({ size });
  await screen.findByRole("button", { name: "Following 15-122" });
  expect(examFact()).toHaveTextContent(/^Final examMon, May 3, 1 - 4 PMTEP 1403$/);
});

it("has the final exams of all sections until one is chosen", async () => {
  followed = [];
  page = {
    ...summary,
    exams: [
      exam(["Lec 1"], "2027-05-03T13:00", null),
      exam(["Lec 2"], "2027-05-04T17:30", "TEP 1403"),
    ],
  };
  const { unmount } = show();
  await title();
  expect(examFact()).toHaveTextContent(
    "Final examLec 1Mon, May 3, 1 - 4 PMLec 2Tue, May 4, 5:30 - 8:30 PMTEP 1403",
  );
  unmount();
  page = summary;
  show();
  await title();
  expect(screen.queryByRole("heading", { name: "Final exam" })).not.toBeInTheDocument();
});

it("opens a final exam, which has no other section to go to", async () => {
  const final = session(31, "2027-02-04T13:00", {
    title: "15122 Final exam Lec 2",
    section: "Final exam",
    location: "TEP 1403",
    repeats: null,
    going: true,
    every: true,
  });
  sessions = [
    final,
    { ...final, event_id: 32, title: "15122 Final exam Lec 1", going: false, every: false },
    lecture(12, "2027-02-04T11:00", "Lec 2", true),
    lecture(13, "2027-02-04T15:00", "A"),
  ];
  show({ event: 31, day: "2027-02-04" });
  fireEvent.click(await screen.findByRole("button", { name: "Going" }));
  expect(screen.getByText("Final exam")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "TEP 1403" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Final exam schedule" })).toHaveAttribute(
    "href",
    "https://www.cmu.edu/hub/docs/final-exams.pdf",
  );
  expect(screen.queryByText("Other sections this week")).not.toBeInTheDocument();
  await waitFor(() => expect(put).toHaveBeenCalled());
  const changes = [{ event_id: 31, day: "2027-02-04", going: false }];
  expect((put.mock.calls[0]![1] as { changes: unknown }).changes).toEqual(changes);
  // And back, without choosing a section.
  fireEvent.click(await screen.findByRole("button", { name: "Go" }));
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
  expect(put.mock.calls[1]![0]).toBe("/calendar/going");
});
