import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Sections from "../app/components/host/Sections";
import { api } from "../app/utils/api/api";
import { dayKey, fromKey } from "../app/utils/days";
import { nextWeekOf } from "../app/utils/sections";
import { getSchedule } from "../app/utils/api/schedules";
import type { Course, CourseTerm } from "../app/utils/types";
import { useAuth } from "../context/AuthContext";
import { useCalendar } from "../context/CalendarContext";
import { useSchedule } from "../context/ScheduleContext";
import { meets, section, term } from "./hosts";
import Providers from "../app/components/frame/Providers";

vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));
vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
}));

const exam = meets(["TU"], "19:00", "20:20");
const lectures = [
  section("Lec 1", [meets(["TU", "TH"], "09:30", "10:50"), exam]),
  section("Lec 2", [meets(["TU", "TH"], "11:00", "12:20", "GHC 4401"), exam]),
];
const recitations = [
  section("A", [meets(["FR"], "09:00", "09:50")]),
  section("B", [meets(["FR"], "10:00", "10:50")]),
  section("J", [meets(["FR"], "09:00", "09:50", "WEH 5302")]),
  section("K", [meets(["FR"], "14:00", "14:50")]),
];
const algebra: Course = {
  org_id: 9,
  name: "21-241 Matrices",
  terms: [term([section("A", [meets(["MO", "FR"], "10:30", "11:20")])], { chosen: ["A"] })],
};

const put = vi.spyOn(api, "put");
// oxlint-disable-next-line react-hooks/rules-of-hooks -- a mock, the same everywhere
const auth = useAuth() as { isSignedIn: boolean; signIn: () => void };
let schedule: { schedule_id: number; courses: Course[]; clubs: [] };

function Day() {
  const { loading } = useSchedule();
  const { day } = useCalendar();
  return <output aria-label="Day in view">{loading ? "" : day}</output>;
}
const dayInView = () => screen.getByRole("status", { name: "Day in view" });

async function show(terms: CourseTerm[], size: "panel" | "page" = "panel") {
  const course = { org_id: 3, name: "15-122 Principles", terms };
  schedule = { schedule_id: 7, courses: [course, algebra], clubs: [] };
  render(
    <Providers>
      <Sections course={course} size={size} />
      <Day />
    </Providers>,
  );
  await waitFor(() => expect(dayInView()).toHaveTextContent("2027-01-13"));
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const pressed = () =>
  screen.getAllByRole("button", { pressed: true }).map((block) => block.textContent);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-13T15:00:00Z"), toFake: ["Date"] });
  localStorage.clear();
  auth.isSignedIn = true;
  vi.spyOn(api, "get").mockReset().mockResolvedValue({ data: [] });
  vi.mocked(getSchedule)
    .mockReset()
    .mockImplementation(() => Promise.resolve(schedule));
  // Saves like the API: the section takes the place of the one of its kind.
  put.mockReset().mockImplementation((_, body) => {
    const { section: name } = body as { section: string };
    const [course, ...others] = schedule.courses;
    const [first, ...rest] = course!.terms;
    const kept = first!.chosen.filter(
      (other) => other.startsWith("Lec") !== name.startsWith("Lec"),
    );
    const saved = { ...first!, chosen: [...kept, name], needs: null };
    schedule = { ...schedule, courses: [{ ...course!, terms: [saved, ...rest] }, ...others] };
    return Promise.resolve({ data: {} });
  });
});
afterEach(() => {
  auth.isSignedIn = true;
  vi.useRealTimers();
});

it("has one button for each time, reached once, that says when it is and what it overlaps", async () => {
  await show([term([...lectures, ...recitations])]);
  expect(
    screen
      .getAllByRole("button", { name: /[AP]M/ })
      .map((block) => block.getAttribute("aria-label")),
  ).toEqual([
    "Lecture 1, Tue Thu 9:30 - 10:50 AM, Tue 7 - 8:20 PM",
    "Lecture 2, Tue Thu 11 AM - 12:20 PM, Tue 7 - 8:20 PM",
    "Sections A, J, Fri 9 - 9:50 AM",
    "Recitation B, Fri 10 - 10:50 AM, overlaps 21-241",
    "Recitation K, Fri 2 - 2:50 PM",
  ]);
  // The other days are there for the eye and the mouse.
  const thursday = screen.getAllByText("L1").at(-1)!.closest("button")!;
  expect(thursday).toHaveAttribute("tabindex", "-1");
});

it("chooses at once where there is nothing to say first", async () => {
  await show([term([...lectures, ...recitations], { chosen: ["Lec 1"], needs: "section" })]);
  expect(screen.getByText("Choose your recitation", { selector: "p" })).toBeInTheDocument();

  fireEvent.click(button(/^Lecture 2/));
  fireEvent.click(button(/^Recitation K/));
  expect(new Set(pressed())).toEqual(new Set(["L2", "K"]));

  await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
  expect(put.mock.calls).toEqual([
    ["/schedules/7/organizations/3/section", { semester: "Spring_27", section: "Lec 2" }],
    ["/schedules/7/organizations/3/section", { semester: "Spring_27", section: "K" }],
  ]);
  expect(screen.getByText("GHC 4401")).toBeInTheDocument();
  expect(screen.queryByText("Choose your recitation", { selector: "p" })).not.toBeInTheDocument();
});

it("says what a section overlaps before it is chosen, and works with the keyboard", async () => {
  await show([term(recitations)]);
  const block = button(/^Section B/);
  fireEvent.click(block);
  expect(put).not.toHaveBeenCalled();
  expect(block).toHaveAttribute("aria-expanded", "true");
  const options = screen.getByRole("group", { name: "Fri 10 - 10:50 AM" });
  expect(options).toHaveTextContent("Overlaps 21-241");
  const choose = within(options).getByRole("button", { name: "Choose: Section B" });
  expect(choose).toHaveFocus();

  // Closes this and not the panel.
  expect(fireEvent.keyDown(choose, { key: "Escape" })).toBe(false);
  expect(screen.queryByRole("group")).not.toBeInTheDocument();
  expect(block).toHaveFocus();

  fireEvent.click(block);
  fireEvent.click(button("Choose: Section B"));
  await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("group")).not.toBeInTheDocument();
  expect(block).toHaveFocus();
  expect(screen.getByText("Overlaps 21-241")).toBeInTheDocument();
});

it("lists the sections that meet at the same time, with their rooms", async () => {
  await show([term(recitations)]);
  fireEvent.click(button(/^Sections A, J/));
  const rows = within(screen.getByRole("group")).getAllByRole("listitem");
  expect(rows.map((row) => row.textContent)).toEqual([
    "Section AChoose",
    "Section JWEH 5302Choose",
  ]);
  fireEvent.click(button("Choose: Section J"));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(expect.anything(), { semester: "Spring_27", section: "J" }),
  );
  expect(pressed()).toEqual(["J"]);
});

it("goes back to what is saved when saving fails, and offers another try", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  put.mockRejectedValueOnce(new Error("offline"));
  await show([term(recitations, { chosen: ["A"] })]);
  await waitFor(() => expect(pressed()).toEqual(["A"]));
  fireEvent.click(button(/^Section K/));

  const again = await screen.findByRole("button", { name: "Try again" });
  await waitFor(() => expect(pressed()).toEqual(["A"]));
  fireEvent.click(again);
  await waitFor(() => expect(pressed()).toEqual(["K"]));
});

it("does not offer the lecture that everyone has, and says when it is", async () => {
  await show([term([section("Lec", [meets(["MO"], "08:00", "08:50")]), ...recitations])]);
  expect(screen.queryByRole("button", { name: /^Lec/ })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Lecture" }).parentElement).toHaveTextContent(
    "Mon 8 - 8:50 AM",
  );
});

it("draws each campus on its own, on its own clock, and dates minis", async () => {
  const doha = { location: "Doha, Qatar", event_timezone: "Asia/Qatar" };
  await show([
    term([
      section("A3", [meets(["MO"], "09:00", "09:50")], { last_day: "2027-03-05" }),
      ...recitations,
      section("W", [meets(["MO"], "06:30", "07:20")], doha),
    ]),
  ]);
  const weeks = () =>
    screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.closest("section")!);
  expect(weeks()).toHaveLength(1);
  fireEvent.click(button("Sections in Doha"));
  const [pittsburgh, qatar] = weeks();
  expect(qatar).toHaveTextContent("DohaThis week, GMT+3");
  expect(within(pittsburgh!).queryByRole("button", { name: /^Section W/ })).toBeNull();
  expect(
    within(qatar!).getByRole("button", { name: "Section W, Mon 2:30 - 3:20 PM" }),
  ).toBeInTheDocument();

  fireEvent.click(button(/^Section A3/));
  await waitFor(() => expect(pittsburgh).toHaveTextContent("Jan 12 - Mar 5"));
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
  const [spring, fall] = await screen.findAllByRole("button", { name: /^Not taking it/ });
  expect(spring).toHaveAccessibleName("Not taking it in Spring 2027");
  expect(fall).toHaveAttribute("aria-pressed", "false");
  put.mockResolvedValue({ data: {} });
  fireEvent.click(spring!);
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith(expect.anything(), { semester: "Spring_27", section: null }),
  );
});

it("asks no more for the section of someone who does not take it, and can undo that", async () => {
  await show([term([...lectures, ...recitations], { chosen: ["Lec 2"], needs: "section" })]);
  const asks = () => screen.queryAllByText("Choose your recitation").length;
  expect(asks()).toBeGreaterThan(0);
  put.mockResolvedValue({ data: {} });
  schedule = {
    ...schedule,
    courses: [{ ...schedule.courses[0]!, terms: [term([...lectures, ...recitations])] }, algebra],
  };
  fireEvent.click(button("Not taking it"));
  await waitFor(() => expect(asks()).toBe(0));
  expect(button("Not taking it")).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(button("Undo"));
  await waitFor(() => expect(put.mock.lastCall![1]).toMatchObject({ section: "Lec 2" }));
});

it("moves the calendar to a mini that starts later, and only then", async () => {
  await show([
    term([
      recitations[3]!,
      section("B4", [meets(["FR"], "12:00", "12:50")], { first_day: "2027-03-15" }),
    ]),
  ]);
  fireEvent.click(button(/^Section K/));
  expect(dayInView()).toHaveTextContent("2027-01-13");
  fireEvent.click(button(/^Section B4/));
  expect(dayInView()).toHaveTextContent("2027-03-15");
});

it("says how many fit on a page, in the week it is", async () => {
  await show([term([...lectures, ...recitations], { chosen: ["Lec 2"] })], "page");
  await waitFor(() => expect(screen.getByText("3 of 4 fit your schedule")).toBeInTheDocument());
  expect(screen.getByText("2 of 2 fit your schedule")).toBeInTheDocument();
  expect(screen.getByText("Lec 2", { selector: "strong" })).toBeInTheDocument();
  expect(screen.getByText("Wed").parentElement).toHaveTextContent("13Wed");
  expect(screen.getByText("Wed").parentElement).toHaveClass("text-now");
});

it("offers a section whose time is not known yet", async () => {
  await show([term([section("A", [meets(["FR"], "09:00", "09:50")]), section("B", [])])]);
  fireEvent.click(button("Choose: Section B (time TBA)"));
  await waitFor(() => expect(put.mock.lastCall![1]).toMatchObject({ section: "B" }));
  expect(await screen.findByRole("button", { name: /^Your section: Section B/ })).toBeVisible();
  expect(screen.getByText("Time TBA")).toBeInTheDocument();
});

it("shows everything to someone who is not signed in, and asks them to sign in to choose", async () => {
  auth.isSignedIn = false;
  await show([term(recitations)], "page");
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.queryByText(/overlap|fit your schedule/i)).not.toBeInTheDocument();
  expect(screen.getByText("4 sections")).toBeInTheDocument();
  fireEvent.click(button(/^Section K/));
  expect(auth.signIn).not.toHaveBeenCalled();
  fireEvent.click(button("Choose: Section K"));
  expect(auth.signIn).toHaveBeenCalled();
});

it.each([
  ["before a semester, its first one", "2026-12-27", "2027-01-17"],
  ["in a break, the one after", "2027-03-07", "2027-03-14"],
  ["after it, none", "2027-05-02", undefined],
])("finds the next week with classes of theirs: %s", (_, sunday, next) => {
  const [first_day, last_day] = ["2027-01-19", "2027-04-30"];
  const own = { ...section("A", []), first_day, last_day };
  const other = { ...own, name: "B", first_day: "2027-01-05" };
  const course = { ...algebra, terms: [term([own, other], { chosen: ["A"] })] };
  const found = nextWeekOf([course], fromKey(sunday));
  expect(found && dayKey(found)).toBe(next);
});
