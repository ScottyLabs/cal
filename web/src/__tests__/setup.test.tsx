import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Home from "../app/(calendar)/page";
import FirstSchedule from "../app/components/FirstSchedule";
import { memory } from "../app/hooks/useRemembered";
import { api } from "../app/utils/api/api";
import { createSchedule, getSchedule, getTerm } from "../app/utils/api/schedules";
import type { ClassSection, ClubListing, Course } from "../app/utils/types";
import { useCalendar } from "../context/CalendarContext";
import { Providers } from "./test-utils";

vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
  getTerm: vi.fn(),
  createSchedule: vi.fn(),
}));

const TODAY = "2026-12-23";
const FIRST_CLASS = "2027-01-12";

const section = (name: string): ClassSection => ({
  name,
  is_lecture: false,
  location: "Pittsburgh, Pennsylvania",
  event_timezone: "America/New_York",
  first_day: FIRST_CLASS,
  last_day: "2027-05-05",
  meetings: [
    {
      days: ["TU"],
      start_datetime: `${FIRST_CLASS}T15:00:00Z`,
      end_datetime: `${FIRST_CLASS}T15:50:00Z`,
    },
  ],
});
const course = (org_id: number, name: string, sections: string[]): Course => ({
  org_id,
  name,
  terms: [
    {
      semester: "Spring_27",
      sections: sections.map(section),
      chosen: sections.length === 1 ? sections : [],
      needs: sections.length === 1 ? null : "section",
      missing: [],
    },
  ],
});
const offered = [
  course(1, "15-122 Imperative", ["A", "B"]),
  course(2, "76-101 Interpretation", ["A", "B"]),
  course(3, "99-101 Computing", ["A"]),
];

const club = (id: number, name: string, rest: Partial<ClubListing> = {}): ClubListing => ({
  id,
  name,
  logo: null,
  tags: [],
  about: null,
  managed: false,
  next: null,
  ...rest,
});
const directory = [
  club(100, "Origami Club", {
    about: "We fold paper.",
    next: {
      title: "Folding",
      start_datetime: "2027-01-20T22:00:00Z",
      is_all_day: false,
      event_timezone: "America/New_York",
      location: "DH 1211",
      repeats: "weekly",
    },
  }),
  ...Array.from({ length: 12 }, (_, i) => club(101 + i, `Club ${i}`)),
  club(200, "Zebra Chess", { tags: ["Games"] }),
];

let added: number[];

function InView() {
  const { day, lens } = useCalendar();
  return (
    <>
      <output aria-label="Day">{day}</output>
      <output aria-label="Lens">{JSON.stringify(lens)}</output>
    </>
  );
}
const show = () =>
  render(
    <Providers>
      <FirstSchedule />
      <Home />
      <InView />
    </Providers>,
  );
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const inView = (what: "Day" | "Lens") => screen.getByRole("status", { name: what });

beforeEach(() => {
  vi.stubEnv("TZ", "America/New_York");
  vi.useFakeTimers({ now: new Date(`${TODAY}T17:00:00Z`), toFake: ["Date"] });
  localStorage.clear();
  memory.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  added = [];
  vi.spyOn(api, "post").mockImplementation((path, body) => {
    const { org_id } = body as { org_id: number };
    added = path.includes("remove") ? added.filter((id) => id !== org_id) : [...added, org_id];
    return Promise.resolve({ data: {} });
  });
  vi.spyOn(api, "get").mockImplementation((path) =>
    Promise.resolve({
      data:
        {
          "/organizations/get_course_orgs": offered.map(({ org_id, name }) => ({
            id: org_id,
            label: name,
          })),
          "/organizations/clubs": directory,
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
      Promise.resolve({
        courses: added.flatMap((org) => offered.filter(({ org_id }) => org_id === org)),
        clubs: directory
          .filter((listed) => added.includes(listed.id))
          .map(({ id: org_id, name }) => ({ org_id, name })),
        ...(id && { schedule_id: Number(id) }),
      }),
    );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const start = async () => {
  show();
  await heading("Add your courses");
  await waitFor(() => expect(getSchedule).toHaveBeenLastCalledWith(5));
};
const add = async (number: string) => {
  fireEvent.change(screen.getByRole("combobox"), { target: { value: number } });
  fireEvent.click(await screen.findByRole("option", { name: (name) => name.includes(number) }));
  await screen.findByRole("button", { name: `Unfollow ${number}` });
};

it("gives a new user one schedule named after the term, and starts the setup", async () => {
  show();
  await heading("Add your courses");
  expect(createSchedule).toHaveBeenCalledExactlyOnceWith("Spring 2027");
});

it("never shows for someone who has a schedule, even an empty one", async () => {
  vi.mocked(getSchedule).mockResolvedValue({ courses: [], clubs: [], schedule_id: 5 });
  show();
  expect(await screen.findByText("Your classes go here.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Skip setup" })).not.toBeInTheDocument();
  expect(createSchedule).not.toHaveBeenCalled();
});

it("makes no schedule when the current one failed to load", async () => {
  vi.mocked(getSchedule).mockRejectedValue(new Error("500"));
  show();
  await screen.findByText("Could not load your courses.");
  expect(getTerm).not.toHaveBeenCalled();
});

it("leaves creating a schedule to the person when it fails", async () => {
  const create = vi.fn();
  window.addEventListener("createSchedule", create, { once: true });
  vi.mocked(createSchedule).mockRejectedValue(new Error("500"));
  show();
  expect(await screen.findByText("Your classes go here.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Skip setup" })).not.toBeInTheDocument();

  screen.getByRole("combobox").focus();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "15-122" } });
  fireEvent.click(await screen.findByRole("option", { name: /15-122/ }));
  expect(create).toHaveBeenCalled();
});

it("stays away once skipped, even after the last schedule is deleted", async () => {
  const { unmount } = show();
  await heading("Add your courses");
  press("Skip setup");
  await heading("Courses");
  unmount();

  localStorage.removeItem("scheduleId");
  show();
  await waitFor(() => expect(createSchedule).toHaveBeenCalledTimes(2));
  await screen.findByText("Your classes go here.");
  expect(screen.queryByRole("button", { name: "Skip setup" })).not.toBeInTheDocument();
});

it("goes on where it was after a reload, and ends with Not now", async () => {
  const { unmount } = show();
  await heading("Add your courses");
  press("Next");
  press("Next");
  await heading("Use it with Google Calendar");
  unmount();

  show();
  await heading("Use it with Google Calendar");
  press("Not now");
  await heading("Courses");
});

it("opens the sections of a course that was just added, and shows them in their first week", async () => {
  await start();
  expect(inView("Day")).toHaveTextContent(TODAY);
  await add("15-122");
  await waitFor(() => expect(inView("Lens")).toHaveTextContent('{"host":1}'));
  expect(inView("Day")).toHaveTextContent(FIRST_CLASS);

  await add("76-101");
  await waitFor(() => expect(inView("Lens")).toHaveTextContent('{"host":2}'));
  const toggle = (name: string) => screen.getByRole("button", { name });
  expect(toggle("76-101: Choose a section")).toHaveAttribute("aria-expanded", "true");
  expect(toggle("15-122: Choose a section")).toHaveAttribute("aria-expanded", "false");

  press("15-122: Choose a section");
  const row = screen.getByRole("button", { name: "Unfollow 15-122" }).closest("li")!;
  const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
  fireEvent.click(within(row).getByRole("button", { name: /^Section B/ }));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/schedule/5/courses/1/section", {
      semester: "Spring_27",
      section: "B",
    }),
  );
});

it("asks nothing about a course with one section, and lets go of a wrong one", async () => {
  await start();
  await add("99-101");
  expect(screen.getByText("Section A")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^99-101:/ })).not.toBeInTheDocument();
  await waitFor(() => expect(inView("Day")).toHaveTextContent(FIRST_CLASS));

  press("Unfollow 99-101");
  expect(screen.queryByText("Section A")).not.toBeInTheDocument();
});

it("suggests clubs with what is next, and keeps their order when one is followed", async () => {
  await start();
  press("Next");
  await heading("Follow clubs");
  const follow = await screen.findByRole("button", { name: "Follow Origami Club" });
  expect(follow.closest("li")).toHaveTextContent(
    "Origami ClubWe fold paper.Next: Folding, Wed, Jan 20, 5:00 PM",
  );
  const names = () => screen.getAllByRole("listitem").map((row) => row.textContent!.slice(0, 7));
  const before = names();
  expect(before).toHaveLength(10);
  expect(inView("Lens")).toHaveTextContent("clubs");

  fireEvent.click(follow);
  expect(await screen.findByRole("button", { name: "Following Origami Club" })).toBeInTheDocument();
  expect(names()).toEqual(before);
});

it("finds any club, and keeps it in sight once followed", async () => {
  await start();
  press("Next");
  const search = await screen.findByRole("searchbox", { name: "Search clubs" });
  await screen.findByText("Origami Club");
  fireEvent.change(search, { target: { value: "games" } });
  fireEvent.click(screen.getByRole("button", { name: "Follow Zebra Chess" }));
  await screen.findByRole("button", { name: "Following Zebra Chess" });
  fireEvent.change(search, { target: { value: "nothing like it" } });
  expect(screen.getByText("No clubs found.")).toBeInTheDocument();

  fireEvent.change(search, { target: { value: "" } });
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Zebra Chess");
});
