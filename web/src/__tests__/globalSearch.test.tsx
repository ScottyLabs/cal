import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { beforeEach, expect, it, vi } from "vitest";

import GlobalSearch from "../app/components/search/GlobalSearch";
import { api } from "../app/utils/api/api";
import type { OpenPlan } from "../app/utils/api/plans";
import * as schedules from "../app/utils/api/schedules";
import type { SearchResults } from "../app/utils/api/search";
import Providers from "../app/components/frame/Providers";

// The formats of dates are made when their module loads.
vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));

const time = {
  start_datetime: "2027-01-28T23:30:00+00:00",
  end_datetime: "2027-01-29T00:30:00+00:00",
  is_all_day: false,
  event_timezone: "America/New_York",
};
const chess = {
  courses: [{ id: 5, number: "98-100", name: "Chess" }],
  clubs: [{ id: 7, name: "Chess Club", logo: "/chess.png" }],
  events: [{ id: 11, title: "Chess open", org: "Tepper", org_id: "8", ...time }],
} as unknown as SearchResults;
const nothing: SearchResults = { courses: [], clubs: [], events: [] };

// Answers wait here until a test gives them, by term.
let answers: Record<string, (result: SearchResults | Error) => void>;
let plans: OpenPlan[];
let push: ReturnType<typeof useRouter>["push"];

beforeEach(() => {
  answers = {};
  plans = [];
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(schedules, "getSchedule").mockResolvedValue({
    schedule_id: 1,
    courses: [{ org_id: 1, name: "15-122 Imperative Computation", terms: [] }],
    clubs: [{ org_id: 2, name: "Origami Club", logo: null }],
  });
  vi.spyOn(api, "get").mockImplementation((path, config) => {
    if (path === "/plans") return Promise.resolve({ data: plans });
    if (path !== "/search") return Promise.resolve({ data: [] });
    return new Promise((resolve, reject) => {
      const { term } = config!.params as { term: string };
      answers[term] = (result) =>
        result instanceof Error ? reject(result) : resolve({ data: result });
    });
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
      <GlobalSearch />
      <textarea aria-label="Notes" />
    </Providers>,
  );
  fireEvent.keyDown(document.body, { key: "/" });
  return screen.findByRole("combobox");
}

const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
const asked = (term: string) => waitFor(() => expect(answers[term]).toBeDefined());
const selected = () => screen.getByRole("option", { selected: true });
const inPanel = () => new URLSearchParams(window.location.search).get("open");

async function searchChess(address?: string) {
  const box = await openSearch(address);
  type(box, "chess");
  await asked("chess");
  answers.chess!(chess);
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

it("has the person's own courses and clubs before they type, without asking the API", async () => {
  const box = await openSearch();
  await screen.findByRole("option", { name: /Origami Club/ });
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "15-122\u2002Imperative ComputationCourse",
    "OOrigami ClubClub",
  ]);
  expect(answers).toEqual({});

  fireEvent.keyDown(box, { key: "Enter" });
  expect(inPanel()).toBe("15-122");
});

it("says what each thing is, or when, and to a screen reader who holds it", async () => {
  await searchChess();
  expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual([
    "98-100\u2002ChessCourse",
    "TChess open, TepperJan 28, 6:30 PM",
    "Chess ClubClub",
  ]);
  expect(document.querySelector('[role="option"] img')).toHaveAttribute("src", "/chess.png");
});

it("leads back to what still has no time, also by its name", async () => {
  plans = [{ token: "abc", title: "98-100 chess project", is_yours: false, answers: 2 }];
  const box = await openSearch();
  await screen.findByRole("option", { name: /chess project/ });
  expect(selected()).toHaveAttribute("href", "/events/find/abc");

  type(box, "98-100");
  await asked("98-100");
  answers["98-100"]!({ ...chess, events: [] });
  await screen.findByText("Chess Club");
  expect(screen.getAllByRole("option").map((option) => option.getAttribute("href"))).toEqual([
    "/courses/98-100",
    "/events/find/abc",
    "/clubs/7",
  ]);
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "Enter" });
  expect(push).toHaveBeenCalledWith("/events/find/abc");
});

it("moves with the arrows, around the ends, and opens in the panel with Enter", async () => {
  const box = await searchChess();
  expect(selected()).toHaveTextContent("98-100");

  fireEvent.keyDown(box, { key: "ArrowUp" });
  expect(selected()).toHaveTextContent("Chess Club");
  expect(box).toHaveAttribute("aria-activedescendant", selected().id);
  fireEvent.keyDown(box, { key: "ArrowDown" });
  expect(selected()).toHaveTextContent("98-100");
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "Enter" });

  expect(inPanel()).toBe("event-11.2027-01-28");
  expect(push).not.toHaveBeenCalled();
  await waitFor(() => expect(box).not.toBeInTheDocument());
});

it("says the weekday of what is on in the coming days", async () => {
  vi.useFakeTimers({ now: new Date("2027-01-24T17:00:00Z"), toFake: ["Date"] });
  await searchChess();
  vi.useRealTimers();
  expect(screen.getByRole("option", { name: /Chess open/ })).toHaveTextContent(/Thu 6:30 PM$/);
});

it("opens in the panel with a click", async () => {
  const box = await searchChess();
  fireEvent.click(screen.getByRole("option", { name: /Chess Club/ }));
  expect(inPanel()).toBe("club-7");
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
  expect(push).toHaveBeenCalledWith("/courses/98-100");
  expect(inPanel()).toBeNull();
});

it.each(["/manager", "/clubs/3"])("goes to the full page from %s", async (address) => {
  const box = await searchChess(address);
  fireEvent.keyDown(box, { key: "Enter" });
  expect(push).toHaveBeenCalledWith("/courses/98-100");
});

it("ignores an answer to an older term, and keeps the last results until the next", async () => {
  const box = await openSearch();
  type(box, "chess");
  await asked("chess");
  answers.chess!(chess);
  await screen.findByText("Chess Club");

  type(box, "ro");
  await asked("ro");
  expect(screen.getByText("Chess Club")).toBeInTheDocument();
  type(box, "robot");
  await asked("robot");
  answers.robot!({
    ...nothing,
    clubs: [{ id: 9, name: "Robotics Club", logo: null }],
  });
  await screen.findByText("Robotics Club");
  answers.ro!({ ...nothing, clubs: [{ id: 10, name: "Rowing", logo: null }] });
  await new Promise((resolve) => setTimeout(resolve));

  expect(screen.getByText("Robotics Club")).toBeInTheDocument();
  expect(screen.queryByText("Rowing")).not.toBeInTheDocument();
});

it("opens the first result of the typed term when Enter comes before the answer", async () => {
  const box = await openSearch();
  type(box, "chess");
  fireEvent.keyDown(box, { key: "Enter" });
  expect(inPanel()).toBeNull();
  await asked("chess");
  answers.chess!(chess);

  await waitFor(() => expect(inPanel()).toBe("98-100"));
});

it("says when nothing matches, and when the search failed", async () => {
  const box = await openSearch();
  type(box, "zzz");
  await asked("zzz");
  answers.zzz!(nothing);
  expect(await screen.findByText("No results")).toBeInTheDocument();

  type(box, "chess");
  await asked("chess");
  answers.chess!(new Error("500"));
  const retry = await screen.findByRole("button", { name: "Try again" });
  delete answers.chess;
  fireEvent.click(retry);
  await asked("chess");
  answers.chess!(chess);
  expect(await screen.findByText("Chess Club")).toBeInTheDocument();
});
