import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SectionPicker from "../app/components/SectionPicker";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { ClassSection, Course, CourseTerm, SectionMeeting } from "../app/utils/types";
import { useCalendar } from "../context/CalendarContext";
import { useSchedule } from "../context/ScheduleContext";
import { Providers } from "./test-utils";

vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
}));

/** Times as in Pittsburgh in winter. */
const meets = (days: SectionMeeting["days"], start: string, end: string): SectionMeeting => ({
  days,
  start_datetime: `2027-01-12T${start}:00-05:00`,
  end_datetime: `2027-01-12T${end}:00-05:00`,
});
const section = (
  name: string,
  meetings: SectionMeeting[],
  rest: Partial<ClassSection> = {},
): ClassSection => ({
  name,
  is_lecture: name.startsWith("Lec"),
  location: "Pittsburgh, Pennsylvania",
  event_timezone: "America/New_York",
  first_day: "2027-01-12",
  last_day: "2027-05-05",
  meetings,
  ...rest,
});
const term = (sections: ClassSection[], rest: Partial<CourseTerm> = {}): CourseTerm => ({
  semester: "Spring_27",
  sections,
  chosen: [],
  needs: null,
  missing: [],
  ...rest,
});

const exam = meets(["TU"], "19:00", "20:20");
const lectures = [
  section("Lec 1", [meets(["TU", "TH"], "09:30", "10:50"), exam]),
  section("Lec 2", [meets(["TU", "TH"], "11:00", "12:20"), exam]),
];
const recitations = [
  section("A", [meets(["FR"], "09:00", "09:50")]),
  section("B", [meets(["FR"], "10:00", "10:50")]),
  section("J", [meets(["FR"], "09:00", "09:50")]),
];
const algebra: Course = {
  org_id: 9,
  name: "21-241 Matrices",
  terms: [term([section("A", [meets(["MO", "FR"], "10:30", "11:20")])], { chosen: ["A"] })],
};

const put = vi.spyOn(api, "put");
let schedule: { schedule_id: number; courses: Course[]; clubs: [] };

function Day() {
  const { loading } = useSchedule();
  const { day } = useCalendar();
  return <output aria-label="Day in view">{loading ? "" : day}</output>;
}

async function show(terms: CourseTerm[]) {
  const course = { org_id: 3, name: "15-122 Principles", terms };
  schedule = { schedule_id: 7, courses: [course, algebra], clubs: [] };
  render(
    <Providers>
      <SectionPicker orgId={3} terms={terms} />
      <Day />
    </Providers>,
  );
  await waitFor(() => expect(dayInView()).toHaveTextContent("2027-01-13"));
}
const dayInView = () => screen.getByRole("status", { name: "Day in view" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const rowOf = (name: string | RegExp) => button(name).closest("li")!;

beforeEach(() => {
  vi.stubEnv("TZ", "America/New_York");
  vi.useFakeTimers({ now: new Date("2027-01-13T15:00:00Z"), toFake: ["Date"] });
  localStorage.clear();
  vi.spyOn(api, "get").mockReset().mockResolvedValue({ data: [] });
  vi.mocked(getSchedule)
    .mockReset()
    .mockImplementation(() => Promise.resolve(schedule));
  // Saves like the API: the section takes the place of the one of its kind.
  put.mockReset().mockImplementation((_, body) => {
    const { section: name } = body as { section: string };
    const [course] = schedule.courses;
    const [first, ...rest] = course!.terms;
    const kept = first!.chosen.filter(
      (other) => other.startsWith("Lec") !== name.startsWith("Lec"),
    );
    const saved = { ...first!, chosen: [...kept, name], needs: null };
    schedule = {
      ...schedule,
      courses: [{ ...course!, terms: [saved, ...rest] }, ...schedule.courses.slice(1)],
    };
    return Promise.resolve({ data: {} });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("has one line for each time, with every section that meets then", async () => {
  await show([term([...lectures, ...recitations])]);

  expect(screen.getAllByRole("heading").map((heading) => heading.textContent)).toEqual([
    "Spring 2027",
    "Lectures",
    "Recitations",
  ]);
  expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
    "9:30 - 10:50 AMTue 7:00 - 8:20 PMLec 1",
    "11:00 AM - 12:20 PMTue 7:00 - 8:20 PMLec 2",
    "9:00 - 9:50 AMAJ",
    "10:00 - 10:50 AMOverlaps 21-241B",
  ]);
  expect(button("Section B, Fri 10:00 - 10:50 AM, Overlaps 21-241")).toBeInTheDocument();
});

it("sorts days as they are in a week", async () => {
  await show([
    term([
      section("A", [meets(["TU", "TH"], "08:00", "09:20")]),
      section("B", [meets(["MO", "WE", "FR"], "13:00", "13:50")]),
      section("C", [meets(["MO", "WE", "FR"], "08:00", "08:50")]),
    ]),
  ]);
  expect(screen.getAllByText(/^(Mon|Tue)/).map((days) => days.textContent)).toEqual([
    "Mon Wed Fri",
    "Tue Thu",
  ]);
  expect(screen.getAllByRole("button").map((option) => option.textContent)).toEqual([
    "C",
    "B",
    "A",
  ]);
});

it("saves a lecture and a recitation that are chosen right after each other", async () => {
  await show([term([...lectures, ...recitations], { chosen: ["Lec 1"], needs: "section" })]);
  expect(button(/^Lec 1/)).toHaveAttribute("aria-pressed", "true");

  fireEvent.click(button(/^Lec 2/));
  fireEvent.click(button(/^Section A/));
  const pressed = () =>
    screen.getAllByRole("button", { pressed: true }).map((option) => option.textContent);
  expect(pressed()).toEqual(["Lec 2", "A"]);

  await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
  expect(put.mock.calls).toEqual([
    ["/schedule/7/courses/3/section", { semester: "Spring_27", section: "Lec 2" }],
    ["/schedule/7/courses/3/section", { semester: "Spring_27", section: "A" }],
  ]);
  expect(pressed()).toEqual(["Lec 2", "A"]);

  fireEvent.click(button(/^Section A/));
  expect(put).toHaveBeenCalledTimes(2);
});

it("goes back to what is saved when saving fails, and offers another try", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  put.mockRejectedValueOnce(new Error("offline"));
  await show([term(recitations, { chosen: ["A"] })]);
  await waitFor(() => expect(button(/^Section A/)).toHaveAttribute("aria-pressed", "true"));
  fireEvent.click(button(/^Section B/));

  const again = await screen.findByRole("button", { name: "Try again" });
  await waitFor(() => expect(button(/^Section A/)).toHaveAttribute("aria-pressed", "true"));
  fireEvent.click(again);
  await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(button(/^Section B/)).toHaveAttribute("aria-pressed", "true"));
});

it("does not offer the lecture that everyone has", async () => {
  await show([term([section("Lec", [meets(["MO"], "08:00", "08:50")]), ...recitations])]);
  expect(screen.getByRole("heading", { name: "Lecture" })).toBeInTheDocument();
  expect(screen.getByText("Lec")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Lec/ })).not.toBeInTheDocument();
});

it("keeps campuses apart, in their own time, and dates minis", async () => {
  const doha = { location: "Doha, Qatar", event_timezone: "Asia/Qatar" };
  await show([
    term([
      section("A3", [meets(["FR"], "09:00", "09:50")], { last_day: "2027-03-05" }),
      ...recitations,
      section("W", [meets(["MO"], "06:30", "07:20")], doha),
    ]),
  ]);
  expect(screen.getByRole("heading", { name: "Sections, Pittsburgh" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Section, Doha" })).toBeInTheDocument();
  expect(rowOf(/^Section W/)).toHaveTextContent("2:30 - 3:20 PM GMT+3W");
  expect(rowOf(/^Section A3/)).toHaveTextContent("9:00 - 9:50 AMJan 12 - Mar 5A3");
  expect(within(rowOf(/^Section A,/)).getAllByRole("button")).toHaveLength(2);
});

it("names a section that is gone", async () => {
  await show([term(recitations, { needs: "section", missing: ["R"] })]);
  expect(await screen.findByText("Section R is no longer offered")).toBeInTheDocument();
});

it("can leave a course in one of several semesters", async () => {
  await show([
    term(recitations, { chosen: ["A"] }),
    term(recitations, { semester: "Fall_27", needs: "section" }),
  ]);
  const [spring] = await screen.findAllByRole("button", { name: "Not taking" });
  put.mockResolvedValue({ data: {} });
  fireEvent.click(spring!);
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(expect.anything(), { semester: "Spring_27", section: null }),
  );
});

it("moves the calendar to a mini that starts later, and only then", async () => {
  await show([
    term([
      recitations[0]!,
      section("B4", [meets(["FR"], "10:00", "10:50")], { first_day: "2027-03-15" }),
    ]),
  ]);
  fireEvent.click(button(/^Section A/));
  expect(dayInView()).toHaveTextContent("2027-01-13");
  fireEvent.click(button(/^Section B4/));
  expect(dayInView()).toHaveTextContent("2027-03-15");
});

it("asks for a schedule when there is none", async () => {
  const create = vi.fn();
  window.addEventListener("createSchedule", create, { once: true });
  vi.mocked(getSchedule).mockResolvedValue({ courses: [], clubs: [] });
  await show([term(recitations)]);
  fireEvent.click(button(/^Section A/));
  expect(create).toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});
