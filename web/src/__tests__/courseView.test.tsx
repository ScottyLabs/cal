import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forgetAll } from "../app/data/store";
import CourseView from "../app/components/host/CourseView";
import { useOpen } from "../app/hooks/useOpen";
import { api, ApiError } from "../app/utils/api/api";
import { fetchAcademicDates } from "../app/utils/api/academicDates";
import { getSchedule } from "../app/utils/api/schedules";
import type { Change, Session } from "../app/utils/session";
import type { Course, CourseSummary, FinalExam, Series } from "../app/utils/types";
import { useAuth } from "../context/AuthContext";
import { useCalendar } from "../context/CalendarContext";
import { clubOf, courseOf, meets, section, series, session, term } from "./hosts";
import Providers from "../app/components/frame/Providers";

vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));
vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
}));

const sections = [
  section("Lec 1", [meets(["TU", "TH"], "09:00", "10:00")]),
  section("Lec 2", [meets(["TU", "TH"], "11:00", "12:00")]),
  section("Lec 3", [meets(["TH"], "15:00", "16:00")]),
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
      dates: [
        { event_id: 61, day: "2027-01-25" },
        { event_id: 61, day: "2027-01-28" },
      ],
    },
    {
      title: "Tutoring",
      days: ["SU"],
      start: "14:00",
      end: "16:00",
      timezone: "America/New_York",
      location: "Remote",
      dates: [{ event_id: 62, day: "2027-01-24" }],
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
/** What the course holds beside its classes. */
let held: Series[];
let others: Series[];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-02-01T15:00:00Z"), toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  window.innerWidth = 1440;
  auth.isSignedIn = true;
  followed = [course];
  page = summary;
  sessions = [];
  held = [];
  others = [];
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
      if (path === "/organizations/3/summary") {
        return Promise.resolve({
          data: clubOf({ org_id: 3, type: "COURSE", upcoming: held, others }),
        });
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

it("says all of a course", async () => {
  show();
  await title();
  expect(screen.getByRole("heading", { level: 1, name: "15-122" })).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: "Following 15-122" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Lecture 1/ })).toBeInTheDocument();
  const about = (name: string) => screen.getByRole("heading", { name }).parentElement;
  expect(about("Office hours")).toHaveTextContent("Mon Thu 5 - 8 PMGHC 4301");
  expect(about("Tutoring")).toHaveTextContent("Sun 2 - 4 PM");
  expect(screen.getByText("Source: Schedule of Classes")).toBeInTheDocument();
});

it("leaves an evening that is probably only for exams to the person", async () => {
  const evening = {
    ...meets(["TU"], "19:00", "20:20"),
    next: { event_id: 9, day: "2027-02-02" },
  };
  const [first, second] = [
    sections[0]!,
    section("Lec 2", [meets(["TU", "TH"], "11:00", "12:00")], { evenings: [evening] }),
  ];
  page = courseOf({ terms: [{ semester: "Spring_27", sections: [first, second] }] });
  sessions = [
    lecture(2, "2027-02-02T11:00", "Lec 2", true),
    session(9, "2027-02-02T19:00", { section: "Lec 2", is_evening: true }),
  ];
  show({ event: 9, day: "2027-02-02" });
  expect(await screen.findByRole("link", { name: "Tue 7 - 8:20 PM" })).toBeInTheDocument();
  // Nothing that takes the place of their lecture.
  fireEvent.click(await screen.findByRole("button", { name: "Go" }));
  await screen.findByRole("button", { name: "Going" });
  expect(sessions.map(({ going }) => going)).toEqual([true, true]);
});

it("tells the next office hours from the events of a course", async () => {
  page = { ...summary, help: [] };
  held = [
    series("15-122 Office hours", "2027-02-02T22:00:00Z"),
    series("Review", "2027-02-03T21:00:00Z"),
  ];
  sessions = [
    help(1, "2027-01-31T17:00"),
    help(2, "2027-02-02T17:00"),
    help(3, "2027-02-03T16:00", { title: "Review" }),
    help(5, "2027-02-04T16:00", { title: "15-122 Drop-in tutoring", host_id: 8 }),
    help(4, "2027-02-04T16:00", { course_id: 8, host_id: 8 }),
  ];
  show();
  const next = await part("Upcoming office hours");
  const rowsOf = (list: HTMLElement) =>
    within(list)
      .getAllByRole("listitem")
      .map((row) => row.textContent);
  expect(rowsOf(next)).toEqual([
    "Tue, Feb 22Tue5 - 6 PMOffice hours, GHC 4301Go",
    "Thu, Feb 44Thu4 - 5 PMDrop-in tutoring, GHC 4301Go",
  ]);
  expect(rowsOf(await part("Upcoming events"))).toEqual([expect.stringContaining("Review")]);
  fireEvent.click(within(next).getByRole("button", { name: "Go to 5 - 6 PM, Tue, Feb 2" }));
  await waitFor(() => expect(put).toHaveBeenCalled());
  expect((put.mock.calls[0]![1] as { changes: unknown }).changes).toEqual([
    { event_id: 2, day: "2027-02-02", going: true },
  ]);
});

it("has what students and clubs hold for it apart, with who that is", async () => {
  held = [series("Review", "2027-02-03T21:00:00Z")];
  others = [
    {
      ...series("15-122 study group", "2027-02-04T21:00:00Z"),
      host: { id: 40, name: "Amy Smith", logo: null, kind: "person", course_number: null },
    },
  ];
  show({ size: "page" });
  expect(await part("Upcoming events")).not.toHaveTextContent("study group");
  const theirs = within(await part("From students and clubs"));
  expect(theirs.getByRole("link", { name: /study group.*Amy Smith/ })).toBeInTheDocument();
});

it("goes to another section for one week, to a third one, and back, and shows where they go", async () => {
  sessions = [
    lecture(11, "2027-02-02T09:00", "Lec 1"),
    lecture(12, "2027-02-02T11:00", "Lec 2", true),
    lecture(11, "2027-02-04T09:00", "Lec 1"),
    lecture(12, "2027-02-04T11:00", "Lec 2", true),
    lecture(13, "2027-02-04T15:00", "Lec 3"),
  ];
  window.history.replaceState(null, "", "/?open=15-122.12.2027-02-04");
  function Opened() {
    const { open } = useOpen();
    return open?.kind === "course" && <CourseView size="panel" {...open} />;
  }
  render(<Opened />, { wrapper: Providers });
  const button = (name: string) => screen.findByRole("button", { name });
  const drawn = () =>
    [...document.querySelectorAll(".week-block.is-yours")].map((block) => block.textContent);
  await button("Going");
  expect(drawn()).toEqual(["L2", "L2"]);

  fireEvent.click(await button("Go to 9 - 10 AM, Thu, Feb 4"));
  await button("Back to Lecture 2");
  expect(await button("Going")).toHaveFocus();
  expect(window.location.search).toBe("?open=15-122.11.2027-02-04");
  expect(drawn()).toEqual(["L2", "L1"]);
  expect(screen.getByText(/^This week:/)).toHaveTextContent("This week: Lec 1, Thu 9 - 10 AM");

  fireEvent.click(await button("Go to 3 - 4 PM, Thu, Feb 4"));
  await screen.findByText("Lecture 3");
  fireEvent.click(await button("Back to Lecture 2"));
  await waitFor(() => expect(drawn()).toEqual(["L2", "L2"]));
  expect(screen.queryByRole("button", { name: /^Back to/ })).not.toBeInTheDocument();

  await waitFor(() => expect(put).toHaveBeenCalledTimes(3));
  const changes = put.mock.calls.map(([, body]) => (body as { changes: Change[] }).changes);
  expect(changes.map((both) => both.map(({ event_id, going }) => [event_id, going]))).toEqual([
    [
      [12, false],
      [11, true],
    ],
    [
      [11, false],
      [13, true],
    ],
    [
      [13, false],
      [12, true],
    ],
  ]);
  expect(new Set(changes.flat().map(({ day }) => day))).toEqual(new Set(["2027-02-04"]));
});

it("can drop the course from one of its classes", async () => {
  sessions = [lecture(12, "2027-02-02T11:00", "Lec 2", true)];
  show({ event: 12, day: "2027-02-02" });
  expect(await screen.findByRole("button", { name: "Going" })).toBeInTheDocument();
  vi.spyOn(api, "delete").mockResolvedValue({ data: {} });
  followed = [];
  fireEvent.click(screen.getByRole("button", { name: "Following 15-122" }));
  expect(await screen.findByText("Unfollowed 15-122")).toBeInTheDocument();
});

it.each([
  [{ event: 12, day: "2027-02-04" }, "class", "event 12, 15-122 Lec 2, 2027-02-04"],
  [{}, "course", "/courses/15-122"],
])("sends a report that says what it is about: %o", async (opened, what, about) => {
  sessions = [lecture(12, "2027-02-04T11:00", "Lec 2", true)];
  window.history.replaceState(null, "", "/?open=15-122.12.2027-02-04");
  const post = vi.spyOn(api, "post").mockReset().mockResolvedValue({ data: {} });
  show(opened);
  fireEvent.click(await screen.findByRole("button", { name: "Report a problem" }));
  fireEvent.change(screen.getByRole("textbox", { name: `What's wrong with this ${what}?` }), {
    target: { value: "Wrong room" },
  });
  expect(screen.getByText(/^This goes to the CMU Cal team with your name/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(post).toHaveBeenCalled());
  expect(post.mock.lastCall!.slice(0, 2)).toEqual([
    "/feedback",
    { message: "Wrong room", page: about },
  ]);
  window.history.replaceState(null, "", "/");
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
  forgetAll();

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

it("says that a course does not exist, and the page is not found", async () => {
  page = new ApiError(404);
  const { unmount } = show();
  expect(await screen.findByText("Course not found")).toBeInTheDocument();
  unmount();
  forgetAll();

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
  await waitFor(() =>
    expect(vi.mocked(api.get).mock.calls.map(([path]) => path)).toEqual([
      "/courses/15-122",
      "/organizations/3/summary",
    ]),
  );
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

it("says what a course is about", async () => {
  page = { ...summary, about, website: "https://www.cs.cmu.edu/~15122/" };
  show();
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
  forgetAll();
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

it("has the final exam of the person", async () => {
  page = {
    ...summary,
    exams: [
      exam(["Lec 1"], "2027-05-03T13:00", "DH 2210"),
      exam(["Lec 2"], "2027-05-03T13:00", "TEP 1403"),
      { ...exam([], "2027-05-04T13:00", null), campus: "Doha, Qatar" },
    ],
  };
  show({ size: "page" });
  await screen.findByRole("button", { name: "Following 15-122" });
  expect(examFact()).toHaveTextContent(/^Final examMon, May 3, 1 - 4 PMTEP 1403$/);
});

it("says when finals are until the exam is scheduled", async () => {
  vi.mocked(fetchAcademicDates).mockResolvedValue(
    ["2027-05-06", "2027-05-10"].map((day) => ({ day, name: "Final exams", note: null })),
  );
  page = { ...summary, exams_unknown: ["Spring_27"] };
  show();
  await title();
  await waitFor(() =>
    expect(examFact()).toHaveTextContent("Final examNot scheduled yetFinals are May 6 - 10"),
  );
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
  forgetAll();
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
