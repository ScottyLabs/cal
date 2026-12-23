import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { EventInput } from "@fullcalendar/core";
import type { EventType } from "../app/types/EventType";
import axios from "axios";
import Explore from "../app/explore/page";
import { useUser } from "../context/UserContext";
import { fetchEvents } from "../app/utils/api/events";
import { Providers } from "./test-utils";

vi.mock("../app/components/Calendar", () => ({
  default: ({ events }: { events: EventInput[] }) => (
    <div data-testid="calendar">
      {events.map((event) => `${event.title} ${event.backgroundColor}`).join()}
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
  const { toggleCategoryVisibility } = useUser();
  return <button onClick={() => toggleCategoryVisibility(5)}>toggle category</button>;
}

function renderExplore() {
  render(
    <Providers>
      <Explore />
      <CategoryToggle />
    </Providers>,
  );
}

describe("Explore page", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
    vi.mocked(fetchEvents).mockReset().mockResolvedValue(found("Tartan Tuesday"));
  });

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

    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(screen.getByTestId("calendar")).toHaveTextContent("Tartan Tuesday #6b7280"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.getByTestId("calendar")).not.toHaveTextContent("Tartan Tuesday");
  });

  it("shows an added event of a scheduled org once, in its color, even with its category off", async () => {
    vi.spyOn(axios, "get").mockImplementation(
      saved([{ id: 10, event_id: 2, org_id: 1, title: "15210 A" }]),
    );
    renderExplore();
    const calendar = await screen.findByTestId("calendar");
    await waitFor(() => expect(calendar.textContent).toBe("15210 A #f26d6d"));

    fireEvent.click(screen.getByText("toggle category"));
    expect(calendar.textContent).toBe("15210 A #f26d6d");
  });

  it("links a club event to its host and its RSVP page, without the placeholder location", async () => {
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
    expect(screen.getByRole("link", { name: "Register" })).toHaveAttribute(
      "href",
      "https://tartanconnect.cmu.edu/rsvp_boot?id=1",
    );
    expect(screen.queryByText("See TartanConnect")).not.toBeInTheDocument();
  });

  it("links a class section to its course and offers no Register for the catalog", async () => {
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
    expect(screen.queryByRole("link", { name: "Register" })).not.toBeInTheDocument();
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
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "CLUB" } });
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
    { ids: [] as number[], label: "Add", during: "Remove", message: /save event/ },
    { ids: [7], label: "Remove", during: "Add", message: /remove event/ },
  ])("puts $label back and says so when the request fails", async (test) => {
    let fail: (error: Error) => void = () => undefined;
    const pending = new Promise<never>((_, reject) => (fail = reject));
    vi.spyOn(axios, "get").mockImplementation(saved(test.ids.map((id) => ({ id, event_id: id }))));
    vi.spyOn(axios, "post").mockReturnValue(pending);
    vi.spyOn(axios, "delete").mockReturnValue(pending);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const alert = vi.spyOn(window, "alert").mockImplementation(() => undefined);
    renderExplore();

    fireEvent.click(await screen.findByRole("button", { name: test.label }));
    expect(screen.getByRole("button", { name: test.during })).toBeInTheDocument();

    await act(async () => fail(new Error("500")));
    expect(screen.getByRole("button", { name: test.label })).toBeInTheDocument();
    expect(alert).toHaveBeenCalledWith(expect.stringMatching(test.message));
  });
});
