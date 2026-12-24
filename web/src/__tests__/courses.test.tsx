import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CoursesPage from "../app/courses/page";
import { countText, sectionsText, weekOfFollowed, weekOfListed } from "../app/courses/week";
import { memory } from "../app/hooks/useRemembered";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { Session } from "../app/utils/session";
import type { ClassSection, Course, ListedCourse } from "../app/utils/types";
import { Providers } from "./test-utils";

// Before the imports, which make their date formats once.
vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));
vi.mock("../app/utils/api/schedules", () => ({ getSchedule: vi.fn() }));

const PITTSBURGH = "Pittsburgh, Pennsylvania";
const DOHA = "Doha, Qatar";

const section = (name: string, more: Partial<ClassSection> = {}): ClassSection => ({
  name,
  is_lecture: name.startsWith("Lec"),
  location: PITTSBURGH,
  event_timezone: "America/New_York",
  first_day: "2027-01-12",
  last_day: "2027-05-05",
  meetings: [
    {
      days: ["TU", "TH"],
      start_datetime: "2027-01-12T09:30:00-05:00",
      end_datetime: "2027-01-12T10:50:00-05:00",
      room: null,
    },
  ],
  ...more,
});
const course = (chosen: string[], more: Partial<Course["terms"][number]> = {}): Course => ({
  org_id: 3,
  name: "15-122 Principles of Imperative Computation",
  terms: [
    {
      semester: "Spring_27",
      sections: [section("Lec 1"), section("A"), section("B")],
      chosen,
      needs: null,
      missing: [],
      ...more,
    },
  ],
});
const listed = (sections: ListedCourse["sections"]): ListedCourse => ({
  org_id: 3,
  number: "15-122",
  name: "Principles of Imperative Computation",
  sections,
});
const meets = (days: number[]) => [{ days, start: 570, end: 650 }];

describe("the week of a course", () => {
  it("has the chosen sections apart, on the clock of the campus", () => {
    const [lecture, a, b] = weekOfFollowed(course(["Lec 1", "B"]));
    expect(lecture).toEqual({ days: [2, 4], start: 570, end: 650, chosen: true });
    expect([a!.chosen, b!.chosen]).toEqual([false, true]);
  });

  it("is that of one campus: Pittsburgh, or the one of the person", () => {
    const sections = [
      { campus: DOHA, is_lecture: false, meetings: meets([0]) },
      { campus: PITTSBURGH, is_lecture: false, meetings: meets([1]) },
    ];
    expect(weekOfListed(listed(sections)).map(({ days }) => days)).toEqual([[1]]);
    expect(weekOfListed(listed(sections.slice(0, 1))).map(({ days }) => days)).toEqual([[0]]);

    const doha = section("W", { location: DOHA, event_timezone: "Asia/Qatar" });
    const both = { sections: [section("A"), doha] };
    expect(weekOfFollowed(course(["W"], both)).map(({ start }) => start)).toEqual([17 * 60 + 30]);
    expect(weekOfFollowed(course([], both)).map(({ start }) => start)).toEqual([570]);
  });

  it.each([
    [course(["Lec 1", "B"]), "Lecture 1, Recitation B"],
    [course(["F"], { sections: [section("F")] }), "Section F"],
    [course(["Lec 1"], { needs: "section" }), "Choose your section"],
    [course([]), "No section selected"],
    [{ ...course([]), terms: [] }, "Not offered this semester"],
  ])("says which sections the person is in: %#", (followed, text) => {
    expect(sectionsText(followed)).toBe(text);
  });

  it("counts the sections, and says when they are not in Pittsburgh", () => {
    const at = (campus: string, is_lecture: boolean) => ({ campus, is_lecture, meetings: [] });
    expect(
      countText(
        listed([
          at(PITTSBURGH, true),
          at(PITTSBURGH, false),
          at(PITTSBURGH, false),
          at(DOHA, true),
        ]),
      ),
    ).toBe("1 lecture, 2 recitations");
    expect(countText(listed([at(DOHA, false)]))).toBe("1 section, Doha");
  });
});

describe("CoursesPage", () => {
  // org_id, number, name, [campus, is_lecture, meetings][]
  const packed = (id: number, number: string, name: string) => [
    id,
    number,
    name,
    [[0, 0, [["13", 600, 650]]]],
  ];
  const directory = {
    semester: "Spring_27",
    campuses: [PITTSBURGH],
    courses: [
      packed(3, "15-122", "Principles of Imperative Computation"),
      packed(4, "15-150", "Principles of Functional Programming"),
      packed(5, "21-127", "Concepts of Mathematics"),
      ...Array.from({ length: 70 }, (_, i) => packed(100 + i, `57-${200 + i}`, `Studio ${i}`)),
    ],
  };
  const officeHours = (start: string): Session => ({
    event_id: 9,
    day: start.slice(0, 10),
    title: "Office hours",
    start: `${start}:00-05:00`,
    end: `${start.slice(0, 11)}20:00:00-05:00`,
    all_day: false,
    timezone: "America/New_York",
    location: "GHC 4301",
    host_id: 3,
    host: "15-122 Principles of Imperative Computation",
    kind: "help",
    repeats: "weekly",
    going: false,
    every: false,
    course_id: 3,
  });

  let answer: () => Promise<{ data: unknown }>;
  let sessions: Session[];
  let reachEnd: (() => void) | undefined;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2027-02-02T15:00:00Z"), toFake: ["Date"] });
    memory.clear();
    window.history.replaceState(null, "", "/courses");
    answer = () => Promise.resolve({ data: directory });
    sessions = [];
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
    vi.mocked(getSchedule).mockResolvedValue({
      schedule_id: 1,
      courses: [course(["Lec 1", "B"])],
      clubs: [],
    });
    vi.spyOn(api, "get").mockImplementation((path) => {
      if (path === "/organizations/courses") return answer();
      return Promise.resolve({ data: path === "/calendar/" ? sessions : [] });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const open = () =>
    render(
      <Providers>
        <CoursesPage />
      </Providers>,
    );
  const search = (term: string) =>
    fireEvent.change(screen.getByRole("searchbox", { name: "Search courses" }), {
      target: { value: term },
    });
  const numbers = () =>
    screen
      .getAllByRole("link")
      .map((link) => /\d\d-\d{3}/.exec(link.textContent ?? "")?.[0])
      .filter(Boolean);

  it("has the person's courses first, with their sections and the next office hours", async () => {
    sessions = [officeHours("2027-02-02T17:00"), officeHours("2027-02-03T17:00")];
    open();
    const own = await screen.findByRole("link", { name: /15-122/ });
    expect(own).toHaveTextContent("15-122Lecture 1, Recitation B");
    await waitFor(() => expect(own).toHaveTextContent("Office hours today at 5 PM"));
  });

  it("says so when there are no office hours in the next days", async () => {
    open();
    expect(await screen.findByText("No office hours this week")).toBeInTheDocument();
  });

  it("goes from a department to its courses and back, without closing what is open", async () => {
    window.history.replaceState(null, "", "/courses?open=club-12");
    open();
    fireEvent.click(await screen.findByRole("link", { name: "15Computer Science2" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("15 Computer Science2");
    expect(numbers()).toEqual(["15-122", "15-150"]);
    expect(window.location.search).toBe("?open=club-12&department=15");

    search("functional");
    await waitFor(() => expect(numbers()).toEqual(["15-150"]));
    search("mathematics");
    expect(
      await screen.findByText('No courses in Spring 2027 match "mathematics"'),
    ).toBeInTheDocument();
    search("");
    fireEvent.click(screen.getByRole("link", { name: "All departments" }));
    expect(await screen.findByRole("heading", { name: "Departments" })).toBeInTheDocument();
    expect(window.location.search).toBe("?open=club-12");
  });

  it.each([
    ["15122", "15-122"],
    ["15-122", "15-122"],
    ["imperative", "15-122"],
    ["concepts math", "21-127"],
  ])("finds %s", async (term, number) => {
    open();
    await screen.findByRole("heading", { name: "Departments" });
    search(term);
    await waitFor(() => expect(numbers()).toEqual([number]));
  });

  it("opens a course beside the list, and remembers the search", async () => {
    const { unmount } = open();
    await screen.findByRole("heading", { name: "Departments" });
    search("15-1");
    const link = await screen.findByRole("link", { name: /15-150/ });
    fireEvent.click(link);
    expect(window.location.search).toBe("?open=15-150");
    expect(link).toHaveAttribute("aria-current", "true");
    expect(numbers()).toEqual(["15-122", "15-150"]);

    unmount();
    open();
    expect(await screen.findByRole("link", { name: /15-150/ })).toBeInTheDocument();
    expect(screen.getByRole("searchbox")).toHaveValue("15-1");
  });

  it("follows from the row, without opening it", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    window.history.replaceState(null, "", "/courses?department=15");
    open();
    const row = (await screen.findByRole("link", { name: /15-150/ })).closest("li")!;
    const button = within(row).getByRole("button", { name: "Follow 15-150" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() =>
      expect(post.mock.calls.map(([path, body]) => [path, body])).toEqual([
        ["/users/add_org_to_schedule", { schedule_id: 1, org_id: 4 }],
      ]),
    );
    expect(window.location.search).toBe("?department=15");
  });

  it("shows more of a long list near its end", async () => {
    window.history.replaceState(null, "", "/courses?department=57");
    open();
    await screen.findByText("Studio 0");
    expect(numbers()).toHaveLength(60);
    await waitFor(() => expect(reachEnd).toBeDefined());
    act(() => reachEnd!());
    expect(numbers()).toHaveLength(70);
    expect(reachEnd).toBeUndefined();
  });

  it("offers another try when the courses do not load, and keeps the person's own", async () => {
    answer = () => Promise.reject(new Error("500"));
    open();
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(await screen.findByRole("link", { name: /15-122/ })).toBeInTheDocument();
    answer = () => Promise.resolve({ data: directory });
    fireEvent.click(retry);
    expect(await screen.findByRole("link", { name: /Computer Science/ })).toBeInTheDocument();
  });

  it("says when no semester is known", async () => {
    answer = () => Promise.resolve({ data: { semester: null, campuses: [], courses: [] } });
    open();
    expect(
      await screen.findByText("Next semester's courses aren't available yet."),
    ).toBeInTheDocument();
  });
});
