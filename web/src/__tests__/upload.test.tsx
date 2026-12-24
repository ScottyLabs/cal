import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axios, { AxiosError, type AxiosResponse } from "axios";
import ModalRender from "../app/components/ModalRender";
import { api } from "../app/utils/api/api";
import { fetchAllTags, fetchImport, previewIcalLink, readIcalLink } from "../app/utils/api/events";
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
} as CategoryOrg;
const LINK = "https://calendar.google.com/calendar/ical/x/public/basic.ics";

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

async function findEvents(link: string) {
  openUploadDialog();
  fireEvent.click(await screen.findByRole("button", { name: "Import calendar" }));
  fireEvent.change(await screen.findByLabelText("Calendar link"), { target: { value: link } });
  fireEvent.click(screen.getByRole("button", { name: "Find events" }));
}

describe("Upload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
    vi.spyOn(api, "get").mockResolvedValue({ data: [] });
    vi.mocked(fetchAllTags).mockResolvedValue([]);
    vi.mocked(getAdminCategories).mockReset().mockResolvedValue([category]);
  });

  it("can be closed while clubs load", () => {
    vi.mocked(getAdminCategories).mockReturnValue(new Promise(() => undefined));
    openUploadDialog();

    expect(screen.getByLabelText("Loading your clubs")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says when clubs could not be loaded, and tries again", async () => {
    vi.mocked(getAdminCategories).mockRejectedValueOnce(new Error("500"));
    openUploadDialog();

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText("Host")).toHaveDisplayValue("ScottyLabs");
  });

  it("tells someone without a club how to get access", async () => {
    vi.mocked(getAdminCategories).mockResolvedValue([]);
    openUploadDialog();

    expect(await screen.findByRole("link", { name: "Request access" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Host")).not.toBeInTheDocument();
  });

  it("shows what a calendar holds, imports it, and says how many events came in", async () => {
    vi.mocked(previewIcalLink).mockResolvedValue({
      status: 200,
      data: { name: "Origami", events: 12, too_old: 2, titles: ["GBM", "Paper fair"] },
    });
    vi.mocked(readIcalLink).mockResolvedValue({
      status: 201,
      data: { message: "", calendar_source_id: 3 },
    });
    vi.mocked(fetchImport)
      .mockResolvedValueOnce({ status: "syncing", events: 0 })
      .mockResolvedValue({ status: "ok", events: 12 });
    await findEvents(LINK);

    expect(await screen.findByText("12 events: GBM, Paper fair...")).toBeInTheDocument();
    expect(screen.getByText("2 events from over a year ago will be left out.")).toBeInTheDocument();
    expect(readIcalLink).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Import 12 events" }));

    expect(
      await screen.findByText(/^12 events from this calendar are now in/, {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(readIcalLink).toHaveBeenCalledWith({ gcal_link: LINK, org_id: "2", category_id: 5 });
  });

  it("says why a calendar cannot be read, and keeps the link", async () => {
    const response = { status: 400, data: { error: "That calendar is private." } } as AxiosResponse;
    vi.mocked(previewIcalLink).mockRejectedValue(
      new AxiosError("400", undefined, undefined, undefined, response),
    );
    await findEvents(LINK);

    await waitFor(() =>
      expect(screen.getByLabelText("Calendar link")).toHaveAccessibleDescription(
        "That calendar is private.",
      ),
    );
    expect(screen.getByLabelText("Calendar link")).toHaveValue(LINK);
  });
});
