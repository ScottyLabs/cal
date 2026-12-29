import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Calendar from "../app/components/calendar/Calendar";
import DayPanel from "../app/components/calendar/DayPanel";
import Providers from "../app/components/frame/Providers";
import { api } from "../app/utils/api/api";
import { fetchUpdates, seeUpdates, type Update } from "../app/utils/api/updates";

const AT = "2027-02-02T15:00:00Z";
const club = {
  id: 9,
  name: "Origami Club",
  logo: null,
  kind: "club" as const,
  course_number: null,
};
const start = "2027-02-05T20:00:00-05:00";

const moved: Update = {
  ids: [1, 2],
  title: "Late Night Dumplings",
  host: club,
  date: {
    event_id: 5,
    day: "2027-02-05",
    start,
    end: "2027-02-05T21:00:00-05:00",
    all_day: false,
    timezone: "America/New_York",
    location: "WEH 5403",
  },
  changes: [
    { kind: "in" },
    {
      kind: "moved",
      was: "2027-02-05T19:00:00-05:00",
      was_place: "DH 1212",
      later: false,
      quote: "The kitchen is busy.",
    },
  ],
};
const asked: Update = {
  ids: [],
  title: "KGB",
  host: { ...club, id: 4, name: "KGB" },
  date: null,
  changes: [{ kind: "claim", claim_id: 7, by: "Ada Lee", andrew_id: "adalee", quote: "treasurer" }],
};

const answer = (...updates: Update[]) =>
  vi.mocked(fetchUpdates).mockResolvedValue({ at: AT, updates });
const show = () => render(<DayPanel />, { wrapper: Providers });
const rows = async () => {
  const part = (await screen.findByRole("heading", { name: "Updates" })).closest("section")!;
  return within(part).getAllByRole("listitem");
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(AT), shouldAdvanceTime: true });
  vi.mocked(fetchUpdates).mockReset();
  vi.mocked(seeUpdates).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(api, "get").mockResolvedValue({ data: [] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("draws the day only once it is known what is above it", async () => {
  let give: (answer: { at: string; updates: Update[] }) => void = () => undefined;
  vi.mocked(fetchUpdates).mockReturnValue(new Promise((resolve) => (give = resolve)));
  show();
  await act(async () => {});
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  await act(async () => give({ at: AT, updates: [] }));
  expect(screen.getAllByRole("heading").map((one) => one.textContent)).toEqual(["Today"]);
});

it.each([
  ["a week without a day beside it", 900, "/", [moved], 1],
  ["a month on a phone", 390, "/?view=month", [moved], 1],
  ["nothing that changed", 900, "/", [], 0],
  ["the day beside it, which has them", 1440, "/", [moved], 0],
  ["the day itself", 900, "/?view=day", [moved], 0],
])("has the word for them in the bar with %s", async (_, width, path, updates, count) => {
  vi.stubGlobal("innerWidth", width);
  window.history.replaceState(null, "", path);
  answer(...updates);
  render(<Calendar />, { wrapper: Providers });
  await screen.findAllByRole("button", { name: /^Next/ });
  await act(async () => {});
  const words = screen.queryAllByRole("button", { name: "Updates" });
  expect(words).toHaveLength(count);
  words.forEach((word) => fireEvent.click(word));
  if (count) expect(window.location.search).toBe(width < 768 ? "?view=day" : "?open=day");
});

it("has what waits for an answer first, and three until more are asked for", async () => {
  const date = moved.date!;
  const event = (id: number): Update => ({ ...moved, ids: [id], date: { ...date, event_id: id } });
  answer(event(11), event(12), event(13), asked);
  document.elementFromPoint = () => null;
  show();
  expect((await rows()).map((row) => /KGB|Dumplings/.exec(row.textContent)![0])).toEqual([
    "KGB",
    "Dumplings",
    "Dumplings",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "1 more" }));
  expect(await rows()).toHaveLength(4);
});

it("is only on the calendar", async () => {
  window.history.replaceState(null, "", "/courses");
  answer(moved);
  show();
  expect(await screen.findByRole("heading", { name: "Today" })).toBeInTheDocument();
  expect(screen.queryByText("Updates")).not.toBeInTheDocument();
});

it("still has the day when they could not be loaded", async () => {
  vi.mocked(fetchUpdates).mockRejectedValue(new Error("Network Error"));
  show();
  expect(await screen.findByRole("heading", { name: "Today" })).toBeInTheDocument();
});

it("says what changed", async () => {
  answer(moved);
  show();
  const [row] = await rows();
  const link = within(row!).getByRole("link");
  expect(link).toHaveTextContent(
    `Late Night DumplingsYou're in. A spot opened up.Moved 7 PM 8 PMDH 1212 WEH 5403"The kitchen is busy."`,
  );
  expect(link).toHaveAttribute("href", "/events/5?day=2027-02-05");
});

it("tells a new officer who added them, and leads to what they can do", async () => {
  answer({ ...asked, ids: [3], changes: [{ kind: "added", by: "Dee Osei", role: "manager" }] });
  show();
  const link = within((await rows())[0]!).getByRole("link");
  expect(link).toHaveTextContent("KGBDee Osei added you. You can now host for this club");
  expect(link).toHaveAttribute("href", "/clubs/4?open=manage-4");
});

it("has seen what was on the screen for a moment, and nothing under something else", async () => {
  answer(moved, { ...moved, ids: [3], date: { ...moved.date!, event_id: 6 } }, asked);
  const inView = vi.fn<() => Element | null>(() => null);
  document.elementFromPoint = inView;
  show();
  const all = await rows();
  await act(() => vi.advanceTimersByTimeAsync(5000));
  expect(seeUpdates).not.toHaveBeenCalled();
  inView.mockImplementation(() => within(all[2]!).getByRole("link"));
  await act(() => vi.advanceTimersByTimeAsync(3000));
  expect(vi.mocked(seeUpdates).mock.calls).toEqual([[[3], AT]]);
  expect(await rows()).toHaveLength(3);
});

it("is answered right there", async () => {
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
  const { changes } = asked;
  const alsoAsked = { ...asked, changes: [{ ...changes[0]!, claim_id: 8, by: "Bo Li" }] } as Update;
  answer(asked, alsoAsked);
  show();
  await rows();
  answer(alsoAsked);
  fireEvent.click(screen.getByRole("button", { name: "Approve Ada Lee for KGB" }));
  await waitFor(async () => expect(await rows()).toHaveLength(1));
  expect(post).toHaveBeenCalledWith("/claims/7", { approve: true });
  answer();
  fireEvent.click(screen.getByRole("button", { name: "Approve Bo Li for KGB" }));
  await waitFor(() => expect(screen.queryByText("Updates")).not.toBeInTheDocument());
  expect(post).toHaveBeenLastCalledWith("/claims/8", { approve: true });
});

it.each([
  {
    unsafe: 1,
    other: 2,
    says: /1 report of something inappropriate or unsafe\s*2 more waiting/,
    at: 0,
  },
  { unsafe: 0, other: 2, says: /2 waiting/, at: 1 },
])(
  "leads site admins to $unsafe unsafe and $other other reports",
  async ({ says, at, ...counts }) => {
    const feedback = { ids: [], title: "Feedback", host: null, date: null };
    answer(moved, { ...feedback, changes: [{ kind: "feedback", ...counts }] });
    show();
    const row = (await rows())[at]!;
    expect(row).toHaveTextContent(says);
    expect(within(row).getByRole("link", { name: /^Feedback/ })).toHaveAttribute(
      "href",
      "/manager",
    );
  },
);
