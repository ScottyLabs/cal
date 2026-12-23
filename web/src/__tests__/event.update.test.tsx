import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ModalEventUpdate from "../app/components/ModalEventUpdate";
import type { EventType } from "../app/types/EventType";
import { fetchAllTags, updateEvent } from "../app/utils/api/events";

const { openDetails } = vi.hoisted(() => ({ openDetails: vi.fn() }));
vi.mock("../context/EventStateContext", () => ({ useEventState: () => ({ openDetails }) }));
vi.mock("../app/utils/api/events");

// 6 to 7 PM in Pittsburgh.
const event: EventType = {
  id: 1,
  title: "GBM",
  start_datetime: "2027-01-14T23:00:00.000Z",
  end_datetime: "2027-01-15T00:00:00.000Z",
  is_all_day: false,
  event_timezone: "America/New_York",
  location: "DH 1212",
  org_id: "2",
  category_id: "5",
};

function edit(overrides: Partial<EventType> = {}) {
  render(
    <ModalEventUpdate
      show
      onClose={vi.fn()}
      oldEventInfo={{ ...event, ...overrides }}
      savedEventTags={[]}
    />,
  );
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save Changes" }));
const sent = () => vi.mocked(updateEvent).mock.calls[0]?.[1].updated_event;

describe("Edit event", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchAllTags).mockResolvedValue([]);
    vi.mocked(updateEvent).mockResolvedValue(event);
  });

  it("stays open with an error when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(updateEvent).mockRejectedValue(new Error("500"));
    edit();
    save();

    expect(await screen.findByText(/could not be saved/)).toBeInTheDocument();
    expect(openDetails).not.toHaveBeenCalled();
  });

  it("keeps the times of an event when only the title changes", async () => {
    edit({ end_datetime: "2027-01-16T00:00:00.000Z" });
    fireEvent.change(screen.getByLabelText(/Event Title/), { target: { value: "Hackathon" } });
    save();

    await waitFor(() => expect(openDetails).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      title: "Hackathon",
      start_datetime: "2027-01-14T23:00:00.000Z",
      end_datetime: "2027-01-16T00:00:00.000Z",
      is_all_day: false,
    });
  });

  it("sends All day as whole days in the event's timezone", async () => {
    edit();
    fireEvent.click(screen.getByLabelText("All day"));
    save();

    await waitFor(() => expect(openDetails).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      start_datetime: "2027-01-14T05:00:00.000Z",
      end_datetime: "2027-01-15T05:00:00.000Z",
      is_all_day: true,
    });
  });

  it("keeps the clock time when the timezone changes", async () => {
    edit();
    fireEvent.mouseDown(screen.getByText("America/New_York", { selector: "[role=combobox]" }));
    fireEvent.click(await screen.findByRole("option", { name: "America/Los_Angeles" }));
    save();

    await waitFor(() => expect(openDetails).toHaveBeenCalled());
    expect(sent()).toMatchObject({
      start_datetime: "2027-01-15T02:00:00.000Z",
      event_timezone: "America/Los_Angeles",
    });
  });

  it("rejects an end before the start next to the field", () => {
    edit({ end_datetime: "2027-01-14T22:00:00.000Z" });
    save();

    expect(screen.getByText("End time is before the start")).toBeInTheDocument();
    expect(updateEvent).not.toHaveBeenCalled();
  });
});
