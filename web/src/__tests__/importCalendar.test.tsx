import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import ModalEventLink from "../app/components/ModalEventLink";
import { fetchImport, previewIcalLink, readIcalLink } from "../app/utils/api/events";
import type { CategoryOrg } from "../app/utils/types";
import { Providers } from "./test-utils";

vi.mock("../app/utils/api/calendar");
vi.mock("../app/utils/api/events");

const category = {
  id: 5,
  name: "Meetings",
  org_id: "2",
  organization_name: "ScottyLabs",
} as CategoryOrg;
const LINK = "https://calendar.google.com/calendar/ical/x/public/basic.ics";

function findEvents(link: string) {
  render(
    <Providers>
      <ModalEventLink categories={[category]} onClose={vi.fn()} />
    </Providers>,
  );
  fireEvent.change(screen.getByLabelText("Calendar link"), { target: { value: link } });
  fireEvent.click(screen.getByRole("button", { name: "Find events" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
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
  findEvents(LINK);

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
  findEvents(LINK);

  await waitFor(() =>
    expect(screen.getByLabelText("Calendar link")).toHaveAccessibleDescription(
      "That calendar is private.",
    ),
  );
  expect(screen.getByLabelText("Calendar link")).toHaveValue(LINK);
});
