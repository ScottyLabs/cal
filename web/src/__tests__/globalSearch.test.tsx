import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import GlobalSearch from "../app/components/GlobalSearch";
import { api } from "../app/utils/api/api";
import type { SearchResults } from "../app/utils/api/search";
import { titleOf } from "../app/utils/session";
import { useCalendar } from "../context/CalendarContext";
import { Providers } from "./test-utils";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/" }));

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
Element.prototype.scrollIntoView = vi.fn();

const time = {
  start_datetime: "2027-01-28T23:30:00+00:00",
  end_datetime: "2027-01-29T00:30:00+00:00",
  is_all_day: false,
  event_timezone: "America/New_York",
};
const chess = {
  courses: [{ id: 5, number: "98-100", name: "Chess" }],
  clubs: [{ id: 7, name: "Chess Club", next_event: { title: "Blitz night", ...time } }],
  events: [{ id: 11, title: "Chess open", org: "Tepper", org_id: "8", ...time }],
} as unknown as SearchResults;
const nothing: SearchResults = { courses: [], clubs: [], events: [] };

// Answers wait here until a test gives them, by term.
let answers: Record<string, (result: SearchResults | Error) => void>;

beforeEach(() => {
  push.mockReset();
  answers = {};
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(api, "get").mockImplementation((path, config) => {
    if (path !== "/search/") return Promise.resolve({ data: [] });
    return new Promise((resolve, reject) => {
      const { term } = config?.params as { term: string };
      answers[term] = (result) =>
        result instanceof Error ? reject(result) : resolve({ data: result });
    });
  });
});

function Opened() {
  const { selected } = useCalendar();
  return <p>Opened: {selected && `${titleOf(selected)}, ${selected.host}`}</p>;
}

async function openSearch() {
  render(
    <Providers>
      <GlobalSearch />
      <Opened />
      <textarea aria-label="Notes" />
    </Providers>,
  );
  fireEvent.keyDown(document.body, { key: "/" });
  return screen.findByRole("combobox");
}

const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });
const asked = (term: string) => waitFor(() => expect(answers[term]).toBeDefined());
const selected = () => screen.getByRole("option", { selected: true });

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

it("groups what it finds, with a line of context", async () => {
  type(await openSearch(), "chess");
  await asked("chess");
  answers.chess!(chess);

  expect(await screen.findByRole("group", { name: "Courses" })).toHaveTextContent("98-100 Chess");
  const club = screen.getByRole("group", { name: "Clubs" });
  expect(club).toHaveTextContent("Chess Club");
  expect(club).toHaveTextContent("Next: Blitz nightThu, Jan 28, 6:30 - 7:30 PM");
  const event = screen.getByRole("group", { name: "Events" });
  expect(event).toHaveTextContent("Chess openTepperThu, Jan 28, 6:30 - 7:30 PM");
  expect(screen.getAllByRole("option").map((option) => option.getAttribute("href"))).toEqual([
    "/courses/98-100",
    "/clubs/7",
    null,
  ]);
});

it("moves with the arrows, around the ends, and opens with Enter", async () => {
  const box = await openSearch();
  type(box, "chess");
  await asked("chess");
  answers.chess!(chess);
  await screen.findByRole("group", { name: "Courses" });
  expect(selected()).toHaveTextContent("98-100 Chess");

  fireEvent.keyDown(box, { key: "ArrowUp" });
  expect(selected()).toHaveTextContent("Chess open");
  expect(box).toHaveAttribute("aria-activedescendant", selected().id);
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "ArrowDown" });
  expect(selected()).toHaveTextContent("Chess Club");
  fireEvent.keyDown(box, { key: "ArrowDown" });
  fireEvent.keyDown(box, { key: "Enter" });

  expect(screen.getByText("Opened: Chess open, Tepper")).toBeInTheDocument();
  await waitFor(() => expect(box).not.toBeInTheDocument());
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
    clubs: [{ id: 9, name: "Robotics Club", logo: null, next_event: null }],
  });
  await screen.findByText("Robotics Club");
  answers.ro!({ ...nothing, clubs: [{ id: 10, name: "Rowing", logo: null, next_event: null }] });
  await new Promise((resolve) => setTimeout(resolve));

  expect(screen.getByText("Robotics Club")).toBeInTheDocument();
  expect(screen.queryByText("Rowing")).not.toBeInTheDocument();
});

it("opens the first result of the typed term when Enter comes before the answer", async () => {
  const box = await openSearch();
  type(box, "chess");
  fireEvent.keyDown(box, { key: "Enter" });
  expect(push).not.toHaveBeenCalled();
  await asked("chess");
  answers.chess!(chess);

  await waitFor(() => expect(push).toHaveBeenCalledWith("/courses/98-100"));
});

it("says when nothing matches, and when the search failed", async () => {
  const box = await openSearch();
  type(box, "zzz");
  await asked("zzz");
  answers.zzz!(nothing);
  expect(await screen.findByRole("status", { name: "" })).toBeInTheDocument();
  expect(
    await screen.findByText('No courses, clubs or coming events match "zzz"'),
  ).toBeInTheDocument();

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
