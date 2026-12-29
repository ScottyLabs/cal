import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forgetAll } from "../app/data/store";
import Frame from "../app/components/frame/Frame";
import { memory } from "../app/hooks/useRemembered";
import { api, ApiError } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import toJpeg from "../app/utils/toJpeg";
import type { ClassSection, ClubListing, Course } from "../app/utils/types";
import { useCalendar } from "../context/CalendarContext";
import Providers from "../app/components/frame/Providers";

vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
  listSchedules: () => Promise.resolve([{ id: 5, name: "Spring 2027" }]),
}));

vi.mock("../app/utils/toJpeg");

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
      room: null,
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
const next: ClubListing["next"] = {
  title: "Folding",
  start_datetime: "2027-01-20T22:00:00Z",
  is_all_day: false,
  event_timezone: "America/New_York",
  location: "DH 1211",
  repeats: "weekly",
};
const directory = [
  club(100, "Origami Club", { about: "We fold paper.", tags: ["Maker Activities"], next }),
  ...Array.from({ length: 12 }, (_, i) => club(101 + i, `Club ${i}`, { next })),
  club(200, "Zebra Chess", { tags: ["Games"] }),
];

let added: number[];
/** What the account still asks, until they finish. */
let asks: "first" | "term" | null;

function InView() {
  const { day, host } = useCalendar();
  return (
    <>
      <output aria-label="Day">{day}</output>
      <output aria-label="Host">{host}</output>
    </>
  );
}
const show = () =>
  render(
    <Providers>
      <Frame>
        <InView />
      </Frame>
    </Providers>,
  );
const heading = (name: string) =>
  screen.findByRole(
    "heading",
    { level: 1, name },
    {
      onTimeout: () => {
        const texts = (role: string) => screen.queryAllByRole(role).map((one) => one.textContent);
        const kept = Object.entries(sessionStorage).join(" ");
        const at = JSON.stringify(window.history.state);
        return new Error(
          `No "${name}" but ${texts("heading").join(" / ")} with ${texts("button").join(" / ")}, kept ${kept}, at ${at} of ${window.history.length}`,
        );
      },
    },
  );
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const isOver = () =>
  waitFor(() =>
    expect(
      screen.queryByRole("button", { name: /^(Skip setup|Not now)$/ }),
    ).not.toBeInTheDocument(),
  );
const suggested = () =>
  screen
    .getAllByRole("button", { name: /^Follow(ing)? / })
    .map((button) => button.getAttribute("aria-label")!.replace(/^Follow(ing)? /, ""));
const inView = (what: "Day" | "Host") => screen.getByRole("status", { name: what });

beforeEach(() => {
  vi.stubEnv("TZ", "America/New_York");
  vi.useFakeTimers({ now: new Date(`${TODAY}T17:00:00Z`), toFake: ["Date", "performance"] });
  sessionStorage.clear();
  memory.clear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  added = [];
  const orgOf = (path: string) => Number(path.split("/").pop());
  vi.spyOn(api, "put").mockImplementation((path) => {
    added = [...added, orgOf(path)];
    return Promise.resolve({ data: {} });
  });
  vi.spyOn(api, "delete").mockImplementation((path) => {
    if (path === "/schedules/5/setup") asks = null;
    added = added.filter((id) => id !== orgOf(path));
    return Promise.resolve({ data: {} });
  });
  vi.spyOn(api, "get").mockImplementation((path) =>
    Promise.resolve({
      data:
        {
          "/courses/names": offered.map(({ org_id, name }) => ({
            id: org_id,
            name,
          })),
          "/search": { hosts: [], events: [] },
          "/clubs": directory,
        }[path] ?? [],
    }),
  );
  asks = "first";
  vi.mocked(getSchedule)
    .mockReset()
    .mockImplementation(() => {
      const courses = added.flatMap((org) => offered.filter(({ org_id }) => org_id === org));
      return Promise.resolve({
        schedule_id: 5,
        name: "Spring 2027",
        setup: asks,
        courses,
        clubs: directory
          .filter((listed) => added.includes(listed.id))
          .map(({ id: org_id, name, logo }) => ({ org_id, name, logo })),
      });
    });
});
afterEach(async () => {
  // A step back in the history arrives later, and is not for the next test.
  await new Promise((resolve) => setTimeout(resolve));
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const start = async () => {
  show();
  await heading("Add your courses");
  // Its effects come a moment after its heading, and nobody is faster than that.
  await act(async () => {});
};
const add = async (number: string) => {
  fireEvent.change(screen.getByRole("combobox"), { target: { value: number } });
  fireEvent.click(await screen.findByRole("option", { name: (name) => name.includes(number) }));
  await screen.findByRole("button", { name: `Remove ${number}` });
};

/** The same person on another device. */
const elsewhere = () => {
  sessionStorage.clear();
  return show();
};
const isQuiet = async () => {
  const { unmount } = elsewhere();
  await screen.findByRole("button", { name: /^Account, .*Spring 2027$/ });
  await isOver();
  unmount();
  forgetAll();
};

it.each([
  ["a course without its section", "first", [1, 3], "Add your courses"],
  ["courses, but no clubs", "first", [3], "Follow clubs"],
  ["courses and clubs", "first", [3, 100], "Connect Google Calendar"],
  ["what goes on from last semester", "term", [100], "Add your courses"],
] as const)("goes on where it stopped, on another device with %s", async (_, asked, has, step) => {
  [asks, added] = [asked, [...has]];
  show();
  await heading(step);
});

it("does not ask someone in a new semester who has classes", async () => {
  [asks, added] = ["term", [3]];
  await isQuiet();
});

it("stays away once skipped", async () => {
  await start();
  press("Skip setup");
  await isOver();
  cleanup();
  forgetAll();
  await isQuiet();
});

it("asks someone who comes back in a new semester only for their courses", async () => {
  [added, asks] = [[100], "term"];
  show();
  await heading("Add your courses");
  expect(screen.queryByText(/^Step/)).not.toBeInTheDocument();
  expect(screen.getByText("See your classes on your calendar.")).toBeInTheDocument();
  await add("99-101");
  press("Done");
  await isOver();
});

it("goes on where it was after a reload, and ends with a welcome that is there once", async () => {
  const event = {
    event_id: 7,
    day: "2027-01-23",
    title: "Folding night",
    start: "2027-01-23T23:00:00Z",
    end: "2027-01-24T01:00:00Z",
    all_day: false,
    timezone: "America/New_York",
    location: "DH 1211",
    host_id: 100,
    host: "Origami Club",
    kind: "event",
    going: false,
    reason: "Free food",
  };
  const get = vi.mocked(api.get).getMockImplementation()!;
  vi.mocked(api.get).mockImplementation((path, ...rest) =>
    path === "/calendar/suggested" ? Promise.resolve({ data: [event] }) : get(path, ...rest),
  );
  const { unmount } = show();
  await heading("Add your courses");
  press("Next");
  press("Next");
  await heading("Connect Google Calendar");
  unmount();
  forgetAll();

  added = [3, 100];
  const again = show();
  await heading("Connect Google Calendar");
  press("Not now");
  await heading("Welcome to CMU Cal");
  await screen.findByText("1 class is on your calendar, and you follow 1 club.");
  fireEvent.click(await screen.findByRole("button", { name: /^Go to Folding night/ }));
  await waitFor(() =>
    expect(api.put).toHaveBeenCalledWith("/calendar/going", {
      schedule_id: 5,
      changes: [{ event_id: 7, day: "2027-01-23", going: true }],
    }),
  );
  press("Get started");
  again.unmount();
  forgetAll();

  show();
  await screen.findByRole("button", { name: /^Account, .*Spring 2027$/ });
  await isOver();
});

it("opens the sections of a course that was just added, and shows them in their first week", async () => {
  await start();
  expect(inView("Day")).toHaveTextContent(TODAY);
  await add("15-122");
  await waitFor(() => expect(inView("Host")).toHaveTextContent("1"));
  expect(inView("Day")).toHaveTextContent(FIRST_CLASS);

  await add("76-101");
  await waitFor(() => expect(inView("Host")).toHaveTextContent("2"));
  const toggle = (name: string) => screen.getByRole("button", { name });
  expect(toggle("76-101: Choose your section")).toHaveAttribute("aria-expanded", "true");
  expect(toggle("15-122: Choose your section")).toHaveAttribute("aria-expanded", "false");

  press("15-122: Choose your section");
  const row = screen.getByRole("button", { name: "Remove 15-122" }).closest("li")!;
  const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
  // Both meet at the same time, so the map asks which one.
  fireEvent.click(within(row).getByRole("button", { name: /^Sections A, B/ }));
  fireEvent.click(within(row).getByRole("button", { name: "Choose: Section B" }));
  await waitFor(() =>
    expect(put).toHaveBeenCalledWith("/schedules/5/organizations/1/section", {
      semester: "Spring_27",
      section: "B",
    }),
  );
});

it("points out a course without a section once, and lets people go on", async () => {
  await start();
  await add("15-122");
  await waitFor(() => expect(inView("Host")).toHaveTextContent("1"));
  press("Next");
  expect(
    screen.getByText("Your calendar won't have 15-122 until you choose a section."),
  ).toBeInTheDocument();
  await heading("Add your courses");
  press("Continue anyway");
  await heading("Follow clubs");
});

it("goes back a step with the browser, and leaves no steps behind", async () => {
  await start();
  press("Next");
  press("Next");
  await heading("Connect Google Calendar");
  window.history.back();
  await heading("Follow clubs");
  press("Back");
  await heading("Add your courses");
  press("Next");
  press("Skip setup");
  await isOver();
  await waitFor(() => expect(window.history.state).toMatchObject({ setup: { before: 0 } }));
});

it("takes a click at the moment it is there", async () => {
  const clicked = new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      const button = [...document.querySelectorAll("button")].find(
        ({ textContent }) => textContent === "Next",
      );
      if (!button) return;
      observer.disconnect();
      button.click();
      resolve();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  show();
  await waitFor(() => clicked);
  await heading("Follow clubs");
});

it("takes a double click for one, also where the button changes its words", async () => {
  await start();
  const twice = async () => {
    vi.advanceTimersByTime(1000);
    const button = screen.getByRole("button", { name: /^(Next|Continue anyway)$/ });
    fireEvent.click(button, { detail: 1 });
    fireEvent.click(button, { detail: 2 });
    await act(async () => {});
  };
  await add("15-122");
  await twice();
  expect(screen.getByRole("button", { name: "Continue anyway" })).toBeInTheDocument();
  await twice();
  await heading("Follow clubs");
});

it("adds the courses of a screenshot, and names those it did not find", async () => {
  vi.mocked(toJpeg).mockResolvedValue(new Blob());
  const post = vi.spyOn(api, "post").mockImplementation(() => {
    added = [1, 3];
    return Promise.resolve({ data: { added: ["15-122", "99-101"], missing: ["15-999"] } });
  });
  await start();
  const input = screen.getByLabelText("Screenshot or PDF of your schedule");
  fireEvent.change(input, { target: { files: [new File([], "sio.png")] } });
  expect(
    await screen.findByText(
      "Added 2 courses. Check your sections. Couldn't find 15-999 this semester.",
    ),
  ).toBeInTheDocument();
  expect(post.mock.lastCall![0]).toBe("/schedules/5/scan");
  expect(screen.getByRole("button", { name: "Remove 15-122" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Remove 99-101" })).toBeInTheDocument();
});

it.each([
  [409, "This is your Fall 2026 schedule. Upload the one for Spring 2027."],
  [429, "We're still working on your last request. Try again in a minute."],
])("says why the API did not take a screenshot: %i", async (status, error) => {
  vi.mocked(toJpeg).mockResolvedValue(new Blob());
  vi.spyOn(api, "post").mockRejectedValue(new ApiError(status, { error }));
  await start();
  const input = screen.getByLabelText("Screenshot or PDF of your schedule");
  fireEvent.change(input, { target: { files: [new File([], "sio.png")] } });
  expect(await screen.findByText(error)).toBeInTheDocument();
});

it("asks nothing about a course with one section, and lets go of a wrong one", async () => {
  await start();
  await add("99-101");
  expect(screen.getByText("Section A")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^99-101:/ })).not.toBeInTheDocument();
  await waitFor(() => expect(inView("Day")).toHaveTextContent(FIRST_CLASS));

  press("Remove 99-101");
  expect(screen.queryByText("Section A")).not.toBeInTheDocument();
});

it("suggests clubs with what is next, and keeps their order when one is followed", async () => {
  await start();
  press("Next");
  await heading("Follow clubs");
  const follow = await screen.findByRole("button", { name: "Follow Origami Club" });
  expect(follow.closest("li")).toHaveTextContent(
    "Origami ClubWe fold paper.Next Wed, Jan 20, 5 PM",
  );
  const before = suggested();
  expect(before).toHaveLength(10);

  fireEvent.click(follow);
  expect(await screen.findByRole("button", { name: "Following Origami Club" })).toBeInTheDocument();
  expect(suggested()).toEqual(before);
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
  expect(screen.getByText('No clubs match "nothing like it"')).toBeInTheDocument();

  fireEvent.change(search, { target: { value: "" } });
  expect(suggested()[0]).toBe("Zebra Chess");
});

it("takes the whole screen of a phone, but not what a link opens", async () => {
  vi.stubGlobal("innerWidth", 390);
  await start();
  expect(screen.queryByRole("status", { name: "Day" })).not.toBeInTheDocument();
  cleanup();
  forgetAll();

  // Nor someone who is asked when they are free.
  for (const path of ["/clubs", "/events/find/abc"]) {
    window.history.replaceState(null, "", path);
    show();
    await act(async () => {});
    expect(screen.getByRole("status", { name: "Day" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Add your courses" })).not.toBeInTheDocument();
    cleanup();
    forgetAll();
  }
  vi.stubGlobal("innerWidth", 1280);
});
