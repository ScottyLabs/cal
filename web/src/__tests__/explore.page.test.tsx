import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { EventInput } from "@fullcalendar/core";
import axios from "axios";
import Explore from "../app/explore/page";
import { useUser } from "../context/UserContext";
import { fetchEvents } from "../app/utils/api/events";
import { Providers } from "./test-utils";

vi.mock("../app/components/Calendar", () => ({
  default: ({ events }: { events: EventInput[] }) => (
    <div data-testid="calendar">{events.map((event) => event.title).join()}</div>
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
        events: { Lectures: [{ id: 10, event_id: 2, title: "15210 A" }] },
      },
    ],
  }),
}));

vi.mock("../app/utils/api/events", () => ({
  EVENTS_PER_PAGE: 20,
  fetchAllTags: vi.fn().mockResolvedValue([]),
  fetchEvents: vi.fn(),
}));

const found = (title: string) => ({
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

  it("ignores a response that arrives after a newer one", async () => {
    let answerFirst: (page: ReturnType<typeof found>) => void = () => undefined;
    vi.mocked(fetchEvents).mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)));
    renderExplore();

    vi.mocked(fetchEvents).mockResolvedValue(found("Chess night"));
    fireEvent.click(screen.getByText("Club"));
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
});
