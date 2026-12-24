import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { EventInput } from "@fullcalendar/core";
import type { EventType } from "../app/types/EventType";
import axios from "axios";
import Explore from "../app/explore/page";
import { useUser } from "../context/UserContext";
import { fetchEvents } from "../app/utils/api/events";
import { getClubDirectory } from "../app/utils/api/organizations";
import { memory } from "../app/hooks/useRemembered";
import type { ClubListing } from "../app/utils/types";
import { Providers } from "./test-utils";

let url = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(url) }));

vi.mock("../app/utils/api/organizations", async (original) => ({
  ...(await original<object>()),
  getClubDirectory: vi.fn(),
}));

vi.mock("../app/components/Calendar", () => ({
  default: ({ events, date }: { events: EventInput[]; date?: string }) => (
    <div data-testid="calendar" data-date={date}>
      {events.map((event) => `${event.title} ${event.extendedProps?.color ?? "grey"}`).join()}
    </div>
  ),
}));

vi.mock("../app/utils/api/schedules", () => ({
  getSchedule: vi.fn().mockResolvedValue({
    schedule_id: 1,
    clubs: [],
    courses: [
      {
        org_id: 1,
        name: "15-210",
        type: "COURSE",
        categories: [{ id: 5, name: "Lectures" }],
        events: { Lectures: [{ id: 10, event_id: 2, org_id: 1, title: "15210 A" }] },
      },
    ],
  }),
}));

vi.mock("../app/utils/api/events", () => ({
  EVENTS_PER_PAGE: 20,
  fetchAllTags: vi.fn().mockResolvedValue([]),
  fetchEvents: vi.fn(),
}));

// The API answers saved ids and saved occurrences on two routes.
const saved =
  (occurrences: { id: number; event_id: number; org_id?: number; title?: string }[]) =>
  (url: string) =>
    Promise.resolve({
      data: url.endsWith("occurrences") ? occurrences : occurrences.map((o) => o.event_id),
    });

const found = (title: string, details: Partial<EventType> = {}) => ({
  total: 1,
  events: [
    {
      id: 7,
      title,
      start_datetime: "2027-01-19T17:00:00Z",
      end_datetime: "2027-01-19T22:00:00Z",
      is_all_day: false,
      location: "",
      org_id: "1",
      category_id: "5",
      ...details,
    },
  ],
});

function CategoryToggle() {
  const { setCategoriesVisible, visibleCategories } = useUser();
  return (
    <button onClick={() => setCategoriesVisible([5], !visibleCategories.has(5))}>
      toggle category
    </button>
  );
}

const explore = () => (
  <Providers>
    <Explore />
    <CategoryToggle />
  </Providers>
);
const renderExplore = () => render(explore());

describe("Explore page", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "America/New_York");
    localStorage.clear();
    memory.clear();
    url = "";
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
    vi.mocked(fetchEvents).mockReset().mockResolvedValue(found("Tartan Tuesday"));
  });

  afterEach(() => vi.unstubAllEnvs());

  it("shows the schedule on the calendar without visiting home, and follows category toggles", async () => {
    renderExplore();
    await waitFor(() => expect(screen.getByTestId("calendar")).toHaveTextContent("15210 A"));

    fireEvent.click(screen.getByText("toggle category"));
    expect(screen.getByTestId("calendar")).toBeEmptyDOMElement();
  });

  it("shows an added event from an org outside the schedule until it is removed", async () => {
    const occurrence = { id: 70, event_id: 7, org_id: 9, org: "Chess", title: "Tartan Tuesday" };
    vi.spyOn(axios, "post").mockResolvedValue({ data: { occurrences: [occurrence] } });
    vi.spyOn(axios, "delete").mockResolvedValue({ data: {} });
    renderExplore();

    fireEvent.click(await screen.findByRole("button", { name: "Add Tartan Tuesday" }));
    await waitFor(() =>
      expect(screen.getByTestId("calendar")).toHaveTextContent("Tartan Tuesday grey"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove Tartan Tuesday" }));
    expect(screen.getByTestId("calendar")).not.toHaveTextContent("Tartan Tuesday");
  });

  it("shows an added event of a scheduled org once, in its color, even with its category off", async () => {
    vi.spyOn(axios, "get").mockImplementation(
      saved([{ id: 10, event_id: 2, org_id: 1, title: "15210 A" }]),
    );
    renderExplore();
    const calendar = await screen.findByTestId("calendar");
    await waitFor(() => expect(calendar.textContent).toBe("15210 A #2f9e6e"));

    fireEvent.click(screen.getByText("toggle category"));
    expect(calendar.textContent).toBe("15210 A #2f9e6e");
  });

  it("links a club event to its host, and to its page where the place is only there", async () => {
    vi.mocked(fetchEvents).mockResolvedValue(
      found("Lightsaber Training", {
        org: "CMU Star Wars",
        org_type: "CLUB",
        event_type: "CLUB",
        source_url: "https://tartanconnect.cmu.edu/rsvp_boot?id=1",
        location: "See TartanConnect",
      }),
    );
    renderExplore();

    const host = await screen.findByRole("link", { name: "CMU Star Wars" });
    expect(host).toHaveAttribute("href", "/orgs/1");
    expect(screen.getByRole("link", { name: "Place on TartanConnect" })).toHaveAttribute(
      "href",
      "https://tartanconnect.cmu.edu/rsvp_boot?id=1",
    );
    expect(screen.queryByText("See TartanConnect")).not.toBeInTheDocument();
  });

  it("lists class sections apart, linked to their course", async () => {
    vi.mocked(fetchEvents).mockResolvedValue(
      found("15210 A", {
        org: "15-210 Parallel and Sequential Data Structures and Algorithms",
        org_type: "COURSE",
        event_type: "ACADEMIC",
        source_url: "https://enr-apps.as.cmu.edu/open/SOC/SOCServlet/completeSchedule",
        location: "GHC 4401",
      }),
    );
    renderExplore();

    const host = await screen.findByRole("link", { name: /^15-210/ });
    expect(host).toHaveAttribute("href", "/courses/15-210");
    expect(screen.getByText("GHC 4401")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Classes" })).toBeInTheDocument();
  });

  it.each([
    ["2027-01-20", "Today", "2027-01-20", "2027-01-20"],
    ["2027-01-20", "This week", "2027-01-20", "2027-01-23"],
    ["2027-01-20", "This weekend", "2027-01-23", "2027-01-24"],
    ["2027-01-23", "This weekend", "2027-01-23", "2027-01-24"],
    ["2027-01-24", "This weekend", "2027-01-24", "2027-01-24"],
    ["2027-01-24", "This week", "2027-01-24", "2027-01-30"],
  ])("on %s, %s is %s to %s", async (today, preset, start_date, end_date) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T20:00`) });
    renderExplore();
    await screen.findByText("Tartan Tuesday");
    const date = screen.getByLabelText("Date");

    fireEvent.change(date, { target: { value: preset } });
    await waitFor(() =>
      expect(vi.mocked(fetchEvents).mock.lastCall?.[0]).toMatchObject({ start_date, end_date }),
    );
    fireEvent.change(date, { target: { value: "Choose dates" } });
    await waitFor(() =>
      expect(vi.mocked(fetchEvents).mock.lastCall?.[0]).toMatchObject({
        start_date: "",
        end_date: "",
      }),
    );
  });

  it("ignores a response that arrives after a newer one", async () => {
    let answerFirst: (page: ReturnType<typeof found>) => void = () => undefined;
    vi.mocked(fetchEvents).mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)));
    renderExplore();

    vi.mocked(fetchEvents).mockResolvedValue(found("Chess night"));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "This week" } });
    expect(await screen.findByText("Chess night")).toBeInTheDocument();

    await act(async () => answerFirst(found("Stale")));
    expect(screen.queryByText("Stale")).not.toBeInTheDocument();
    expect(screen.getByText("Chess night")).toBeInTheDocument();
  });

  it("offers a retry when loading fails instead of claiming there are no events", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(fetchEvents).mockRejectedValueOnce(new Error("500"));
    renderExplore();

    fireEvent.click(await screen.findByText("Try again"));
    expect(await screen.findByText("Tartan Tuesday")).toBeInTheDocument();
  });

  it.each([
    {
      ids: [] as number[],
      label: /^Add/,
      during: /^Remove/,
      message: "Could not add Tartan Tuesday",
    },
    { ids: [7], label: /^Remove/, during: /^Add/, message: "Could not remove Tartan Tuesday" },
  ])("puts $label back and says so when the request fails", async (test) => {
    let fail: (error: Error) => void = () => undefined;
    const pending = new Promise<never>((_, reject) => (fail = reject));
    vi.spyOn(axios, "get").mockImplementation(
      saved(test.ids.map((id) => ({ id, event_id: id, title: "Tartan Tuesday" }))),
    );
    vi.spyOn(axios, "post").mockReturnValue(pending);
    vi.spyOn(axios, "delete").mockReturnValue(pending);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderExplore();

    fireEvent.click(await screen.findByRole("button", { name: test.label }));
    expect(screen.getByRole("button", { name: test.during })).toBeInTheDocument();

    await act(async () => fail(new Error("500")));
    expect(screen.getByRole("button", { name: test.label })).toBeInTheDocument();
    expect(screen.getByText(test.message)).toBeInTheDocument();
  });

  const at = (start_datetime: string) => ({
    start_datetime,
    end_datetime: new Date(Date.parse(start_datetime) + 3600_000).toISOString(),
    event_timezone: "America/New_York",
  });
  const event = (id: number, title: string, start: string, more = {}) =>
    found(title, { id, ...at(start), ...more }).events[0]!;

  it("puts events under the day they happen in Pittsburgh", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-20T02:00:00Z") });
    const events = [
      event(11, "Late", "2027-01-20T04:30:00Z"),
      event(12, "Early", "2027-01-20T05:30:00Z", { dates: 13 }),
      event(13, "Noon", "2027-01-20T17:00:00Z"),
      event(14, "Next week", "2027-01-28T23:30:00Z"),
    ];
    vi.mocked(fetchEvents).mockResolvedValue({ total: 4, events });
    renderExplore();
    await screen.findByText("Late");

    const days = screen.getAllByRole("heading", { level: 2 }).map((day) => [
      day.textContent,
      ...within(day.parentElement!)
        .getAllByRole("listitem")
        .map((row) => within(row).getAllByRole("button")[0]!.textContent),
    ]);
    expect(days).toEqual([
      ["Today", "Late"],
      ["Tomorrow", "Early", "Noon"],
      ["Thu, Jan 28", "Next week"],
    ]);
    expect(screen.getByText("12:30 - 1:30 AM, 12 more dates")).toBeInTheDocument();
  });

  it("says what an event overlaps, and shows it on the calendar while pointed at", async () => {
    const chess = {
      id: 70,
      event_id: 70,
      title: "Blitz",
      org: "Chess",
      ...at("2027-01-19T17:30:00Z"),
    };
    vi.spyOn(axios, "get").mockImplementation(saved([chess]));
    renderExplore();
    const title = await screen.findByText("Tartan Tuesday");
    expect(await screen.findByText("Overlaps Chess")).toBeInTheDocument();
    const calendar = screen.getByTestId("calendar");
    expect(calendar).not.toHaveTextContent("Tartan Tuesday");

    const row = title.closest("li")!;
    fireEvent.mouseEnter(row);
    expect(calendar).toHaveTextContent("Tartan Tuesday");
    fireEvent.mouseLeave(row);
    expect(calendar).not.toHaveTextContent("Tartan Tuesday");

    fireEvent.click(title);
    expect(calendar).toHaveTextContent("Tartan Tuesday");
    expect(calendar).toHaveAttribute("data-date", "2027-01-19T17:00:00Z");
  });

  it("shows more events on request, and all of them again after leaving and coming back", async () => {
    const page = (first: number) => ({
      total: 25,
      events: Array.from({ length: first === 1 ? 20 : 5 }, (_, i) =>
        event(first + i, `Event ${first + i}`, "2027-01-28T23:30:00Z"),
      ),
    });
    vi.mocked(fetchEvents).mockImplementation(({ page: n }) =>
      Promise.resolve(page(n === 1 ? 1 : 21)),
    );
    const first = renderExplore();
    fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Event 25")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
    const list = screen.getByText("Event 25").closest(".overflow-y-auto")!;
    fireEvent.scroll(list, { target: { scrollTop: 700 } });
    first.unmount();
    vi.mocked(fetchEvents).mockClear();

    renderExplore();
    expect(screen.getByText("Event 25").closest(".overflow-y-auto")!.scrollTop).toBe(700);
    expect(fetchEvents).not.toHaveBeenCalled();
  });

  it("starts from the search it was linked with, and follows a new one", async () => {
    url = "q=chess";
    const { rerender } = renderExplore();
    const lastTerm = () => vi.mocked(fetchEvents).mock.lastCall?.[0].term;
    expect(screen.getByRole("searchbox")).toHaveValue("chess");
    expect(lastTerm()).toBe("chess");
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "Today" } });

    url = "q=origami";
    rerender(explore());
    expect(screen.getByRole("searchbox")).toHaveValue("origami");
    expect(screen.getByLabelText("Date")).toHaveValue("Any date");
    await waitFor(() => expect(lastTerm()).toBe("origami"));
    expect(vi.mocked(fetchEvents).mock.calls.map(([filters]) => filters.term)).not.toContain("");
  });

  describe("clubs", () => {
    const club = (id: number, name: string, details: Partial<ClubListing> = {}) => ({
      id,
      name,
      topics: [],
      next: null,
      last: null,
      ...details,
    });
    const date = (start_datetime: string) => ({
      start_datetime,
      is_all_day: false,
      event_timezone: "America/New_York",
    });
    const names = () =>
      screen.queryAllByRole("listitem").map((row) => within(row).getByRole("link").textContent);

    beforeEach(() => {
      url = "view=clubs";
      vi.mocked(getClubDirectory)
        .mockReset()
        .mockResolvedValue([
          club(4, "Men's Water Polo", {
            topics: ["Sports"],
            next: date("2027-01-28T23:30:00Z"),
          }),
          club(5, "Cin\u00e9 Club", { last: date("2026-12-16T01:00:00Z") }),
          club(6, "Dancers", { topics: ["Dance", "Sports"] }),
        ]);
    });

    it("lists active clubs first and says when each meets", async () => {
      renderExplore();
      expect(await screen.findByText("Next: Thu, Jan 28, 6:30 PM")).toBeInTheDocument();
      expect(screen.getByText("Last event Tue, Dec 15")).toBeInTheDocument();
      expect(names()).toEqual(["Men's Water Polo", "Cin\u00e9 Club", "Dancers"]);
      expect(screen.getByRole("link", { name: "Dancers" })).toHaveAttribute("href", "/orgs/6");
      expect(fetchEvents).not.toHaveBeenCalled();
    });

    it("finds a club whatever the case, accents and punctuation", async () => {
      renderExplore();
      await screen.findByText("Dancers");
      const type = (value: string) =>
        fireEvent.change(screen.getByRole("searchbox"), { target: { value } });

      type("CINE club");
      expect(names()).toEqual(["Cin\u00e9 Club"]);
      type("mens water");
      expect(names()).toEqual(["Men's Water Polo"]);
      type("knitting");
      expect(names()).toEqual([]);
      fireEvent.click(screen.getByRole("button", { name: "Show all clubs" }));
      expect(names()).toHaveLength(3);
    });

    it("filters by the topics clubs have", async () => {
      renderExplore();
      await screen.findByText("Dancers");
      const topic = screen.getByLabelText("Topic");
      expect(
        within(topic)
          .getAllByRole("option")
          .map((o) => o.textContent),
      ).toEqual(["Any topic", "Dance", "Sports"]);
      fireEvent.change(topic, { target: { value: "Dance" } });
      expect(names()).toEqual(["Dancers"]);
    });

    it("offers a retry when clubs do not load", async () => {
      vi.spyOn(console, "error").mockImplementation(() => undefined);
      vi.mocked(getClubDirectory).mockRejectedValueOnce(new Error("500"));
      renderExplore();
      fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
      expect(await screen.findByText("Dancers")).toBeInTheDocument();
    });
  });
});
