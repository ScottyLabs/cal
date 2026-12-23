import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios from "axios";
import ModalRender from "../app/components/ModalRender";
import { api } from "../app/utils/api/api";
import { fetchAllTags, readIcalLink } from "../app/utils/api/events";
import { getAdminCategories } from "../app/utils/api/users";
import type { CategoryOrg } from "../app/utils/types";
import { useEventState } from "../context/EventStateContext";
import { Providers } from "./test-utils";

vi.mock("../app/utils/api/users");
vi.mock("../app/utils/api/events");

const category = {
  id: 5,
  name: "Meetings",
  org_id: "2",
  organization_name: "ScottyLabs",
} as unknown as CategoryOrg;

function Upload() {
  const { openPreUpload } = useEventState();
  return (
    <>
      <button onClick={openPreUpload}>Upload</button>
      <ModalRender />
    </>
  );
}

function openUploadDialog() {
  render(
    <Providers>
      <Upload />
    </Providers>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));
}

describe("Upload", () => {
  beforeEach(() => {
    vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
    vi.spyOn(api, "get").mockResolvedValue({ data: [] });
    vi.mocked(fetchAllTags).mockResolvedValue([]);
    vi.mocked(getAdminCategories).mockReset().mockResolvedValue([category]);
  });

  it("can be closed while calendars load", async () => {
    vi.mocked(getAdminCategories).mockReturnValue(new Promise(() => undefined));
    openUploadDialog();

    expect(await screen.findByText("Loading calendars...")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Loading calendars...")).not.toBeInTheDocument();
  });

  it("says when calendars could not be loaded, and retries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(getAdminCategories).mockRejectedValueOnce(new Error("500"));
    openUploadDialog();

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));

    expect(
      await screen.findByRole("option", { name: "ScottyLabs - Meetings" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["before", ["Career", "Manually fill out the form"]],
    ["after", ["Manually fill out the form", "Career"]],
  ])("keeps the event type picked %s choosing the manual form", async (_, clicks) => {
    openUploadDialog();
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    clicks.forEach((name) => fireEvent.click(screen.getByText(name)));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    // The host field only shows for career events.
    expect(await screen.findByLabelText("Add host")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Club" }));
    expect(screen.queryByLabelText("Add host")).not.toBeInTheDocument();
  });

  it("sends the event type with an import, and does not claim it is done", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => undefined);
    const link = "https://calendar.google.com/calendar/ical/x/public/basic.ics";
    openUploadDialog();
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Career" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: link } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining("started")));
    expect(readIcalLink).toHaveBeenCalledWith(
      expect.objectContaining({ gcal_link: link, event_type: "CAREER" }),
    );
  });
});
