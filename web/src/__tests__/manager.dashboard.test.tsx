import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ManagerContent from "../app/components/ManagerDashboard";
import { createEvent, deleteEvent, fetchAllTags, readIcalLink } from "../app/utils/api/events";
import {
  getAdminsInOrg,
  getCalendarSources,
  getOrganizationData,
} from "../app/utils/api/organizations";
import type { Club, EventOccurrence, Org } from "../app/utils/types";

vi.mock("../app/utils/api/events");
vi.mock("../app/utils/api/organizations");

const org: Org = { id: 2, name: "Origami Club", type: "CLUB" };
const gbm = {
  id: 10,
  event_id: 1,
  title: "GBM",
  description: null,
  start_datetime: "2027-01-14T23:00:00.000Z",
  end_datetime: "2027-01-15T00:00:00.000Z",
  location: "DH 1212",
  is_all_day: false,
  source_url: null,
  recurrence: "ONETIME",
  org_id: 2,
  category_id: 5,
} as EventOccurrence;

describe("Manager dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchAllTags).mockResolvedValue([]);
    vi.mocked(getAdminsInOrg).mockResolvedValue([]);
    vi.mocked(getCalendarSources).mockResolvedValue({ calendar_sources: [] });
    vi.mocked(getOrganizationData).mockResolvedValue({
      org_id: 2,
      name: "Origami Club",
      categories: [
        { id: 5, name: "Meetings" },
        { id: 6, name: "Workshops" },
      ],
      events: { Meetings: [gbm] },
    } as unknown as Club);
    render(<ManagerContent selectedOrg={org} onOrgDeleted={vi.fn()} />);
  });

  it("keeps the dialog open with an error when a delete fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(deleteEvent).mockRejectedValue(new Error("500"));
    const row = (await screen.findByText("GBM")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button"));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("Could not delete. Try again.")).toBeInTheDocument();
  });

  it("adds an event to this club, in a category you choose", async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Add Event" }));

    expect(screen.getByText("Upload to Origami Club - Meetings")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByLabelText("Category"));
    fireEvent.click(await screen.findByRole("option", { name: "Workshops" }));
    expect(screen.getByText("Upload to Origami Club - Workshops")).toBeInTheDocument();
  });

  it("rejects a new event that ends before it starts, next to the field", async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Add Event" }));
    fireEvent.change(screen.getByLabelText(/Event Title/), { target: { value: "GBM 2" } });
    fireEvent.change(screen.getByLabelText(/Add location/), { target: { value: "DH 1212" } });
    const pickers = document.querySelectorAll("input.MuiPickersInputBase-input");
    ["01/14/2027", "06:00 PM", "05:00 PM"].forEach((value, i) =>
      fireEvent.change(pickers[i]!, { target: { value } }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("End time is before the start")).toBeInTheDocument();
    expect(createEvent).not.toHaveBeenCalled();
  });

  it("imports a link as club events by default", async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Add iCal Link" }));
    fireEvent.change(screen.getByPlaceholderText(/calendar.google.com/), {
      target: { value: "https://example.com/a.ics" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import Calendar" }));

    await waitFor(() =>
      expect(readIcalLink).toHaveBeenCalledWith(expect.objectContaining({ event_type: "CLUB" })),
    );
  });
});
