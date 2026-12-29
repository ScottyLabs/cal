import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import EventsPage from "../app/events/page";
import { memory } from "../app/hooks/useRemembered";
import { api } from "../app/utils/api/api";
import type { Session } from "../app/utils/session";
import type { Crowd } from "../app/utils/types";
import { forgetAll } from "../app/data/store";
import { getSchedule } from "../app/utils/api/schedules";
import { section, term } from "./hosts";
import Providers from "../app/components/frame/Providers";

vi.mock("../app/utils/api/schedules", () => ({ getSchedule: vi.fn() }));

const HOUR = 3600_000;
const at = (day: string, time: string) => new Date(`${day}T${time}`);

let id = 0;
function session(title: string, start: Date, hours = 1, more: Partial<Session> = {}): Session {
  return {
    event_id: ++id,
    day: start.toLocaleDateString("en-CA"),
    title,
    start: start.toISOString(),
    end: new Date(start.getTime() + hours * HOUR).toISOString(),
    all_day: false,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    location: "",
    host_id: 7,
    host: "KGB",
    kind: "event",
    repeats: null,
    going: false,
    every: false,
    ...more,
  };
}

type Crowds = Record<string, Crowd>;
let campus: Session[];
let crowds: Promise<Crowds>;
let failing: boolean;
let reachEnd: (() => void) | undefined;
/** The same for each thing that is watched. */
const reached = new Map<Element, () => void>();

/** Tells the page that its end is near, once it waits for that. */
async function scrollToEnd() {
  await waitFor(() => expect(reachEnd).toBeDefined());
  act(() => reachEnd!());
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: at("2027-02-02", "10:00") });
  memory.clear();
  campus = [];
  crowds = Promise.resolve({});
  forgetAll();
  failing = false;
  reachEnd = undefined;
  reached.clear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private report: (entries: { isIntersecting: boolean }[]) => void) {
        reachEnd = () => report([{ isIntersecting: true }]);
      }
      observe(seen: Element) {
        reached.set(seen, () => this.report([{ isIntersecting: true }]));
      }
      disconnect() {
        reachEnd = undefined;
      }
    },
  );
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(getSchedule).mockResolvedValue({
    schedule_id: 1,
    courses: [
      {
        org_id: 1,
        name: "15-122 Principles of Imperative Computation",
        terms: [term([section("A", [])], { chosen: ["A"] })],
      },
    ],
    clubs: [{ org_id: 8, name: "ScottyLabs", logo: null }],
  });
  // Like the API: everything that touches the days asked for.
  vi.spyOn(api, "get").mockImplementation((path, config) => {
    if (path === "/search") return Promise.resolve({ data: { hosts: [], events: [] } });
    if (path === "/events/crowds") return crowds.then((data) => ({ data }));
    if (path !== "/calendar") return Promise.resolve({ data: [] });
    if (failing) return Promise.reject(new Error("500"));
    const { start, end } = config!.params as { start: string; end: string };
    const [from, to] = [at(start, "00:00"), at(end, "00:00")];
    const data = campus.filter((s) => new Date(s.start) < to && new Date(s.end) > from);
    return Promise.resolve({ data });
  });
});

afterEach(() => {
  // Before its observer is gone: a list that is still loading would look for it.
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = () =>
  render(
    <Providers>
      <EventsPage />
    </Providers>,
  );

/** The list as text: each day with what is in it. A poster is read out as its text says. */
const list = () =>
  screen.getAllByRole("heading", { level: 2 }).map((heading) => [
    heading.getAttribute("aria-label") ?? heading.textContent,
    ...within(heading.parentElement!)
      .queryAllByRole("link")
      .map((link) =>
        [...link.querySelectorAll(":scope > span:not([aria-hidden])")]
          .map((line) => line.textContent)
          .join(""),
      ),
  ]);
const row = async (text: RegExp) =>
  (await screen.findByRole("link", { name: text })).closest("li")!;

const help = (start: Date, more: Partial<Session> = {}) =>
  session("Office hours", start, 2, {
    kind: "help",
    host_id: 1,
    host: "15-122 Principles of Imperative Computation",
    course_id: 1,
    ...more,
  });

const search = (term: string) =>
  fireEvent.change(screen.getByRole("searchbox", { name: "Search events" }), {
    target: { value: term },
  });

it("says how to fill the events of clubs for someone who follows none", async () => {
  vi.mocked(getSchedule).mockResolvedValue({ schedule_id: 1, courses: [], clubs: [] });
  open();
  fireEvent.click(await screen.findByRole("button", { name: "Your clubs" }));
  expect(await screen.findByText("Follow clubs to see their events here.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Browse clubs" })).toHaveAttribute("href", "/clubs");
});

it("lists what is still to come on campus, day by day from today", async () => {
  campus = [
    session("Breakfast", at("2027-02-02", "08:00")),
    session("Night shift", at("2027-02-01", "22:00"), 13),
    session("Tartan Tuesday", at("2027-02-02", "12:00"), 5),
    session("Workshop", at("2027-02-03", "18:30"), 1, { host: "SASC" }),
    session("15122 A", at("2027-02-03", "09:00"), 1, { kind: "class", section: "A" }),
    session("Pitch", at("2027-02-12", "17:00")),
  ];
  open();

  await screen.findByRole("link", { name: /Tartan Tuesday/ });
  expect(list()).toEqual([
    [
      "Today, February 2",
      "Night shift, Mon, Feb 1, 10 PM - 11 AM, KGB",
      "Tartan Tuesday, Tue, Feb 2, 12 - 5 PM, KGB",
    ],
    ["Tomorrow, February 3", "Workshop, Wed, Feb 3, 6:30 - 7:30 PM, SASC"],
    ["Friday, February 12", "Pitch, Fri, Feb 12, 5 - 6 PM, KGB"],
  ]);
});

it("says once what goes on for weeks, and until when", async () => {
  campus = [
    session("Merch sale", at("2026-09-04", "09:00"), 208 * 24),
    session("Lunch", at("2027-02-02", "12:00")),
    session("Hackathon", at("2027-02-05", "16:00"), 48),
    session("No classes", at("2027-02-08", "00:00"), 24, { all_day: true }),
    session("Late show", at("2027-03-05", "23:00"), 3),
  ];
  open();
  await screen.findByRole("link", { name: /Lunch/ });
  await scrollToEnd();
  await screen.findByRole("link", { name: /Late show/ });

  expect(list()).toEqual([
    ["Today, February 2", "Lunch, Tue, Feb 2, 12 - 1 PM, KGB"],
    ["Happening now", "Merch saleKGB, until Wed, Mar 31"],
    ["Friday, February 5", "Hackathon, Fri, Feb 5, KGBUntil Sun, Feb 7"],
    ["Monday, February 8", "No classes, Mon, Feb 8, KGB"],
    ["Friday, March 5", "Late show, Fri, Mar 5, 11 PM - 2 AM, KGB"],
  ]);
});

it("has a poster for a weekly meeting this week, and then only a line", async () => {
  campus = [2, 5, 9, 16].map((date) => session("Practice", new Date(2027, 1, date, 19)));
  campus.push(session("Practice", new Date(2027, 2, 9, 19)));
  open();
  await screen.findAllByRole("link", { name: /Practice/ });
  await scrollToEnd();
  await screen.findByRole("heading", { name: "Tuesday, March 9" });
  expect(list().map(([, text]) => text)).toEqual([
    "Practice, Tue, Feb 2, 7 - 8 PM, KGB",
    "Practice, Fri, Feb 5, 7 - 8 PM, KGB",
    "PracticeKGB, 7 - 8 PM",
    "PracticeKGB, 7 - 8 PM",
    "PracticeKGB, 7 - 8 PM",
  ]);
});

it("says under a poster where it is, and of how many go or how often it is only the first", async () => {
  const start = at("2027-02-02", "18:00");
  const place = { location: "DH 1212" };
  const events = [
    session("Chess", start, 1, { ...place, repeats: "weekly" }),
    session("Dance", start, 1, { ...place, repeats: "weekly" }),
    session("Film", start, 1, { ...place, guest_list: true }),
    session("Forum", start, 1, place),
    session("Gala", at("2027-02-02", "17:00"), 1, { ...place, guest_list: true, going: true }),
    session("Hike", start, 1, { repeats: "weekly" }),
  ];
  campus = events;
  const key = (n: number) => `${events[n]!.event_id}/2027-02-02`;
  crowds = Promise.resolve({
    [key(1)]: { going: 34 },
    [key(2)]: { left: 1 },
    [key(3)]: { left: 0 },
    [key(4)]: { left: 0 },
  });
  open();
  await screen.findByRole("link", { name: /34 going/ });
  expect(
    list()[0]!
      .slice(1)
      .map((text) => text.split("KGB")[1]),
  ).toEqual([
    "DH 1212",
    "DH 1212, every week",
    "DH 1212, 34 going",
    "DH 1212, 1 spot left",
    "DH 1212, full",
    "Every week",
  ]);
});

it("makes no new line for how many go when that comes after the list", async () => {
  const events = [
    session("Chess", at("2027-02-02", "18:00")),
    session("Dance", at("2027-02-02", "18:00"), 1, { location: "DH 1212" }),
  ];
  campus = events;
  let come: (found: Crowds) => void = () => undefined;
  crowds = new Promise((resolve) => (come = resolve));
  open();
  await screen.findByRole("link", { name: /Dance/ });
  await act(async () =>
    come(Object.fromEntries(events.map((one) => [`${one.event_id}/${one.day}`, { going: 34 }]))),
  );
  expect(await screen.findByRole("link", { name: /Dance/ })).toHaveTextContent("DH 1212, 34 going");
  expect(screen.getByRole("link", { name: /Chess/ })).not.toHaveTextContent("going");
});

it("has the office hours of the person's courses above the posters, one line for each course", async () => {
  campus = [
    help(at("2027-02-02", "12:00")),
    help(at("2027-02-02", "17:00")),
    // Of a course that is only open beside the list.
    help(at("2027-02-02", "18:00"), { course_id: 5, host_id: 5, host: "21-127 Concepts" }),
    session("Lunch", at("2027-02-02", "11:00")),
    session("Review", at("2027-02-02", "19:00"), 1, { about_course: 1 }),
  ];
  open();
  await waitFor(() =>
    expect(list()).toEqual([
      [
        "Today, February 2",
        "15-122Office hours, 12 - 2 PM, 1 more",
        "Lunch, Tue, Feb 2, 11 AM - 12 PM, KGB",
        "Review, Tue, Feb 2, 7 - 8 PM, KGB",
      ],
    ]),
  );
  fireEvent.click(screen.getByRole("button", { name: "Your courses" }));
  await waitFor(() =>
    expect(list()).toEqual([
      [
        "Today, February 2",
        "15-122Office hours, 12 - 2 PM",
        "15-122Office hours, 5 - 7 PM",
        // Someone else holds it for that course.
        "Review, Tue, Feb 2, 7 - 8 PM, KGB",
      ],
    ]),
  );
});

it("narrows to the person's clubs, and to what fits their week", async () => {
  campus = [
    session("Class", at("2027-02-03", "12:00"), 1, { kind: "class", host_id: 1, going: true }),
    session("Talk", at("2027-02-03", "12:30")),
    session("Build night", at("2027-02-03", "19:00"), 1, { host_id: 8, host: "ScottyLabs" }),
    session("Party", at("2027-02-03", "20:00")),
  ];
  open();
  await screen.findByRole("link", { name: /Talk/ });
  const titles = () =>
    screen.getAllByRole("link").map((link) => /Talk|Build|Party/.exec(link.textContent)![0]);
  expect(titles()).toEqual(["Talk", "Build", "Party"]);
  fireEvent.click(screen.getByRole("button", { name: "Your clubs" }));
  await waitFor(() => expect(titles()).toEqual(["Build"]));
  fireEvent.click(screen.getByRole("button", { name: "Fits your schedule" }));
  await waitFor(() => expect(titles()).toEqual(["Build", "Party"]));
});

it("says that events are in Pittsburgh to someone with all classes elsewhere", async () => {
  campus = [
    session("Party", at("2027-02-03", "20:00"), 1, { is_far: true }),
    session("Webinar", at("2027-02-03", "18:00"), 1, { location: "Zoom" }),
  ];
  open();
  expect(await screen.findByText("These events are in Pittsburgh.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fits your schedule" }));
  await waitFor(() =>
    expect(screen.queryByRole("link", { name: /Party/ })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole("link", { name: /Webinar/ })).toBeInTheDocument();
});

it("narrows to a kind of event, and finds its topics", async () => {
  campus = [
    session("Pizza talk", at("2027-02-02", "18:00"), 1, {
      topics: ["Career Recruiting", "Free Food"],
    }),
    session("Orchestra", at("2027-02-02", "19:00"), 1, { topics: ["Music"] }),
  ];
  open();
  expect(await screen.findByRole("link", { name: /Orchestra/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Free food" }));
  await waitFor(() =>
    expect(screen.queryByRole("link", { name: /Orchestra/ })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole("link", { name: /Pizza talk/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "All" }));
  search("music");
  expect(await screen.findByRole("link", { name: /Orchestra/ })).toBeInTheDocument();
});

it("marks what the person goes to, and what overlaps it", async () => {
  campus = [
    session("Rehearsal", at("2027-02-03", "12:00"), 1, { host: "Choir", host_id: 9, going: true }),
    session("Talk", at("2027-02-03", "12:30")),
    session("Dinner", at("2027-02-03", "18:00")),
  ];
  open();
  expect(await row(/^Rehearsal/)).toHaveTextContent("Going, Choir");
  expect(await row(/Talk/)).toHaveTextContent("KGBOverlaps Rehearsal");
  expect(await row(/Dinner/)).not.toHaveTextContent(/Going|Overlaps/);
});

it("opens an event beside the list, and the form of a new one", async () => {
  campus = [session("Pitch", at("2027-02-20", "17:00"))];
  open();
  fireEvent.click(await screen.findByRole("link", { name: /Pitch/ }));
  expect(window.location.search).toBe(`?open=event-${campus[0]!.event_id}.2027-02-20`);
  expect(screen.getByRole("link", { name: /Pitch/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Host an event" }));
  expect(window.location.search).toBe("?open=draft");
});

it("loads further days at the end of the list, without gaps or doubles", async () => {
  campus = Array.from({ length: 24 }, (_, i) =>
    session(`Night ${i}.`, new Date(2027, 1, 2 + 3 * i, 23), 2),
  );
  open();
  const night = (i: number) => ({ name: (name: string) => name.includes(`Night ${i}.`) });
  await screen.findByRole("link", night(0));
  expect(screen.queryByRole("link", night(10))).not.toBeInTheDocument();

  await scrollToEnd();
  await screen.findByRole("link", night(10));
  await scrollToEnd();
  await screen.findByRole("link", night(23));

  expect(
    screen
      .getAllByRole("link", { name: /Night/ })
      .map((link) => /Night \d+\./.exec(link.textContent)![0]),
  ).toEqual(campus.map(({ title }) => title));
});

it("ends where it stops looking", async () => {
  campus = [session("Carnival", at("2027-04-09", "12:00"))];
  open();
  for (let part = 1; part < 7; part++) {
    await scrollToEnd();
  }
  expect(await screen.findByText("No more events in the next 6 months")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Carnival/ })).toBeInTheDocument();
});

it("finds events months away by title, host and place, by the start of words", async () => {
  campus = [
    session("Start of term", at("2027-02-04", "12:00"), 1, { location: "See TartanConnect" }),
    session("Agap\u00E9 dinner", at("2027-02-05", "18:00"), 1, { host: "Men's Choir" }),
    session("Art show", at("2027-04-20", "12:00"), 1, { host: "KGB", location: "DH 1211" }),
  ];
  open();
  await screen.findByRole("link", { name: /Start of term/ });

  search("art");
  expect(await screen.findByRole("link", { name: /Art show/ })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Start of term/ })).not.toBeInTheDocument();

  search("kgb dh show");
  expect(await screen.findByRole("link", { name: /Art show/ })).toBeInTheDocument();
  search("agape mens");
  expect(await screen.findByRole("link", { name: /Agap\u00E9 dinner/ })).toBeInTheDocument();

  search("tartanconnect");
  expect(
    await screen.findByText('No events in the next 6 months match "tartanconnect"'),
  ).toBeInTheDocument();

  // Not that there is no such event at all.
  fireEvent.click(screen.getByRole("button", { name: "Free food" }));
  search("art show");
  expect(
    await screen.findByText('No free food events in the next 6 months match "art show"'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Search all events" }));
  expect(await screen.findByRole("link", { name: /Art show/ })).toBeInTheDocument();
});

it("offers another try when loading fails", async () => {
  failing = true;
  campus = [session("Pitch", at("2027-02-20", "17:00"))];
  open();
  const retry = await screen.findByRole("button", { name: "Try again" });
  failing = false;
  fireEvent.click(retry);
  expect(await screen.findByRole("link", { name: /Pitch/ })).toBeInTheDocument();
});

it("has the day at the top of the list beside it: what the person goes to, and how much fits between", async () => {
  vi.stubGlobal("innerWidth", 1280);
  campus = [
    session("Lunch", at("2027-02-02", "12:00")),
    session("15122 A", at("2027-02-03", "12:00"), 1, { kind: "class", section: "A", going: true }),
    session("Breakfast", at("2027-02-03", "09:00")),
    session("Talk", at("2027-02-03", "11:30")),
    session("Party", at("2027-02-03", "22:00"), 4),
  ];
  open();
  const day = within(await screen.findByRole("region", { name: "Your day" }));
  const rows = () =>
    day.getAllByRole("listitem").map((row) => row.textContent.replaceAll("\u00A0", " "));
  expect(await day.findByText("1 event fits")).toBeInTheDocument();
  expect(day.getByRole("heading", { name: "Your Tuesday" })).toBeInTheDocument();
  expect(rows()).toEqual(["10 AMFree for the rest of the day1 event fits"]);

  const next = screen.getByRole("heading", { name: "Tomorrow, February 3" });
  act(() => reached.get(next.closest("section")!)!());
  expect(day.getByRole("heading", { name: "Your Wednesday" })).toBeInTheDocument();
  expect(rows()).toEqual([
    "8 AMFree until 12 PM1 event fits",
    expect.stringMatching(/^12 PM.*until 1 PM/),
    "1 PMFree for the rest of the day1 event fits",
  ]);
});
