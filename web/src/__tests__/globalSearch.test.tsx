import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { beforeEach, expect, it, vi } from "vitest";

import GlobalSearch from "../app/components/search/GlobalSearch";
import { fetchAcademicDates } from "../app/utils/api/academicDates";
import { api } from "../app/utils/api/api";
import type { OpenPlan } from "../app/utils/api/plans";
import * as schedules from "../app/utils/api/schedules";
import type { SearchIndex } from "../app/utils/api/search";
import type { Session } from "../app/utils/session";
import { AccountProvider } from "../app/components/frame/Account";
import { session } from "./hosts";
import Providers from "../app/components/frame/Providers";

// The formats of dates are made when their module loads.
vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));

const time = {
  start_datetime: "2027-01-28T23:30:00+00:00",
  end_datetime: "2027-01-29T00:30:00+00:00",
  is_all_day: false,
  event_timezone: "America/New_York",
};
const names = [
  { id: 5, name: "98-100 Chess", managed: false, sections: 1 },
  { id: 6, name: "98-101 Go", managed: false, sections: 1 },
  { id: 12, name: "18-095 Getting Started in Electronics", managed: false, sections: 1 },
];
const index = {
  hosts: [
    { id: 7, name: "Chess Club", logo: "/chess.png", tags: [], words: "" },
    { id: 9, name: "Robotics Club", logo: null, tags: [], words: "" },
  ],
  events: [
    { id: 11, title: "Chess open", org: "Tepper", org_id: "8", location: "", words: "", ...time },
  ],
} as unknown as SearchIndex;

/** What the API says of all there is to search in. */
let answer: () => Promise<{ data: unknown }>;
let plans: OpenPlan[];
let past: Session[];
let push: ReturnType<typeof useRouter>["push"];

beforeEach(() => {
  answer = () => Promise.resolve({ data: index });
  plans = [];
  past = [];
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(schedules, "getSchedule").mockResolvedValue({
    schedule_id: 1,
    courses: [{ org_id: 1, name: "15-122 Imperative Computation", terms: [] }],
    clubs: [{ org_id: 2, name: "Origami Club", logo: null }],
  });
  vi.spyOn(api, "get").mockImplementation((path) => {
    if (path === "/plans") return Promise.resolve({ data: plans });
    if (path === "/calendar/past") return Promise.resolve({ data: past });
    if (path === "/courses/names") return Promise.resolve({ data: names });
    return path === "/search" ? answer() : Promise.resolve({ data: [] });
  });
});

function Router() {
  push = useRouter().push;
  vi.mocked(push).mockReset();
  return null;
}

async function openSearch(address = "/") {
  window.history.replaceState(null, "", address);
  render(
    <Providers>
      <Router />
      <AccountProvider>
        <GlobalSearch />
      </AccountProvider>
      <textarea aria-label="Notes" />
    </Providers>,
  );
  fireEvent.keyDown(document.body, { key: "/" });
  return screen.findByRole("combobox");
}

const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
const selected = () => screen.getByRole("option", { selected: true });
const inPanel = () => new URLSearchParams(window.location.search).get("open");

async function searchChess(address?: string) {
  const box = await openSearch(address);
  type(box, "chess");
  await screen.findByText("Chess Club");
  return box;
}

it("opens with / or Cmd+K, but leaves a slash typed in a field alone", async () => {
  const box = await openSearch();
  fireEvent.keyDown(box, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("combobox")).not.toBeInTheDocument());

  const notes = screen.getByRole("textbox", { name: "Notes" });
  fireEvent.keyDown(notes, { key: "/" });
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  fireEvent.keyDown(notes, { key: "k", metaKey: true });
  expect(await screen.findByRole("combobox")).toBeInTheDocument();
});

it("has what the app can do before they type, and on a phone first their courses and clubs", async () => {
  await openSearch();
  const start = ["Map of campus", "Find a time", "Host an event", "Focus", "Share your week"];
  await screen.findByRole("option", { name: /Focus/ });
  const titles = () =>
    screen.getAllByRole("option").map((option) => option.querySelector(".truncate")!.textContent);
  expect(titles()).toEqual(start);
  cleanup();

  vi.stubGlobal("innerWidth", 390);
  const box = await openSearch();
  await screen.findByRole("option", { name: /Origami Club/ });
  expect(titles()).toEqual(["15-122\u2002Imperative Computation", "Origami Club", ...start]);
  fireEvent.keyDown(box, { key: "Enter" });
  expect(inPanel()).toBe("15-122");
  vi.stubGlobal("innerWidth", 1024);
});

it("says of an event when it is and who holds it", async () => {
  await searchChess();
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "TChess open, TepperJan 28, 6:30 PM",
    "Chess Club",
    "98-100\u2002Chess",
  ]);
  expect(document.querySelector('[role="option"] img')).toHaveAttribute("src", "/chess.png");
});

it("leads back to what still has no time, also by its name", async () => {
  plans = [{ token: "abc", title: "98-100 chess project", is_yours: false, answers: 2 }];
  const box = await openSearch();
  await screen.findByRole("option", { name: /chess project/ });
  expect(selected()).toHaveAttribute("href", "/events/find/abc");

  type(box, "98-100");
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2));
  expect(screen.getAllByRole("option").map((option) => option.getAttribute("href"))).toEqual([
    "/courses/98-100",
    "/events/find/abc",
  ]);
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(push).toHaveBeenCalledWith("/events/find/abc");
});

it("moves with the arrows, around the ends, and opens in the panel with Enter", async () => {
  const box = await searchChess();
  expect(selected()).toHaveTextContent("Chess open");

  fireEvent.keyDown(box, { key: "ArrowUp" });
  expect(selected()).toHaveTextContent("98-100");
  expect(box).toHaveAttribute("aria-activedescendant", selected().id);
  fireEvent.keyDown(box, { key: "ArrowDown" });
  expect(selected()).toHaveTextContent("Chess open");
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "Enter" });

  expect(inPanel()).toBe("club-7");
  expect(push).not.toHaveBeenCalled();
  await waitFor(() => expect(box).not.toBeInTheDocument());
});

it("leaves a click with the command key to the browser, which opens a tab", async () => {
  const box = await searchChess();
  const club = screen.getByRole("option", { name: /Chess Club/ });
  expect(club).toHaveAttribute("href", "/clubs/7");
  fireEvent.click(club, { metaKey: true });
  expect(inPanel()).toBeNull();
  expect(box).toBeInTheDocument();
});

it("opens the full page with Cmd+Enter", async () => {
  const box = await searchChess();
  fireEvent.keyDown(box, { key: "Enter", metaKey: true });
  expect(push).toHaveBeenCalledWith("/events/11?day=2027-01-28");
  expect(inPanel()).toBeNull();
});

it("goes to the full page where there is no panel", async () => {
  const box = await searchChess("/manager");
  fireEvent.keyDown(box, { key: "Enter" });
  expect(push).toHaveBeenCalledWith("/events/11?day=2027-01-28");
});

it("opens the first result when Enter comes before there is something to search in", async () => {
  let arrive = () => {};
  answer = () => new Promise((resolve) => (arrive = () => resolve({ data: index })));
  const box = await openSearch();
  type(box, "chess");
  fireEvent.keyDown(box, { key: "Enter" });
  expect(inPanel()).toBeNull();
  await waitFor(() => expect(api.get).toHaveBeenCalledWith("/search", undefined));
  arrive();
  await waitFor(() => expect(inPanel()).toBe("event-11.2027-01-28"));
});

it("leads to the next day of what the university says", async () => {
  const on = (day: string) => ({ day, name: "Drop deadline", note: null });
  const days = ["2020-03-02", "2027-03-01", "2027-10-01"];
  vi.mocked(fetchAcademicDates).mockResolvedValue(days.map(on));
  const box = await openSearch();
  await screen.findByRole("option", { name: /Focus/ });
  type(box, "drop dead");
  expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual([
    "Drop deadlineMar 1",
  ]);
  expect(selected()).toHaveAttribute("href", "/?day=2027-03-01");
});

it("says when nothing matches, and when the search failed", async () => {
  answer = () => Promise.reject(new Error("500"));
  const box = await openSearch();
  type(box, "chess");
  const retry = await screen.findByRole("button", { name: "Try again" });
  answer = () => Promise.resolve({ data: index });
  fireEvent.click(retry);
  expect(await screen.findByText("Chess Club")).toBeInTheDocument();
  type(box, "zzz");
  expect(await screen.findByText('No results for "zzz"')).toBeInTheDocument();
});

const texts = async () =>
  (await screen.findAllByRole("option")).map((option) => option.textContent);

it("goes to a day that is typed", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-28T20:00:00Z"), toFake: ["Date"] });
  const box = await openSearch();
  await screen.findByRole("option", { name: /Focus/ });
  type(box, "oct 14 2027");
  await waitFor(async () => expect(await texts()).toEqual(["Thu, Oct 14, 2027Your day"]));
  expect(selected()).toHaveAttribute("href", "/?day=2027-10-14");
  vi.useRealTimers();
});

it("leads tonight to the events of today first, and to nothing that only sounds like it", async () => {
  vi.useFakeTimers({ now: new Date("2027-01-25T20:00:00Z"), toFake: ["Date"] });
  names.push({ id: 7, name: "54-252 Introduction to Lighting", managed: false, sections: 1 });
  const box = await openSearch();
  await screen.findByRole("option", { name: /Focus/ });
  type(box, "tonight");
  await waitFor(async () =>
    expect(await texts()).toEqual(["Events todayMon, Jan 25", "Mon, Jan 25Your day"]),
  );
  expect(selected()).toHaveAttribute("href", "/events");
  names.pop();
  vi.useRealTimers();
});

it("has what I went to after what is to come, with its day", async () => {
  const over = { kind: "event", title: "Chess talk", host: "KGB", going: true } as const;
  past = [
    session(41, "2025-10-14T18:00", over),
    // It comes again.
    session(42, "2025-10-14T18:00", { ...over, title: "Chess open", host_id: 8 }),
  ];
  await searchChess();
  await waitFor(async () =>
    expect((await texts()).at(-1)).toMatch(/^.?Chess talk, KGBOct 14, 2025$/),
  );
  expect(await texts()).toHaveLength(4);
});

it.each([
  ["google calendar", "Connect Google Calendar"],
  ["dark mode", "Theme"],
  ["settings", "Connect Google Calendar"],
  ["export", "Add to another calendar"],
  ["add drop", "Your courses"],
  ["focus", "Focus"],
  ["map", "Map of campus"],
  ["privacy", "Privacy"],
])("knows the app: %s", async (typed, title) => {
  const box = await openSearch();
  await screen.findByRole("option", { name: /Focus/ });
  type(box, typed);
  await waitFor(() => expect(selected()).toHaveTextContent(title));
  // "Getting Started" only looks like "settings".
  expect(screen.queryByText(/Getting Started/)).not.toBeInTheDocument();
});

it("opens the dialog of what it found", async () => {
  const box = await openSearch();
  await screen.findByRole("option", { name: /Focus/ });
  type(box, "feedback");
  await screen.findByRole("option", { name: /^Send feedback/ });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(await screen.findByRole("textbox", { name: "What can we improve?" })).toBeInTheDocument();
});
