import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError } from "../app/utils/api/api";
import ModalEventLink from "../app/components/ModalEventLink";
import { getImport, linkCalendar, previewCalendar } from "../app/utils/api/linkedCalendars";
import Providers from "../app/components/frame/Providers";

vi.mock("../app/utils/api/calendar");
vi.mock("../app/utils/api/linkedCalendars");

const category = {
  id: 5,
  name: "Meetings",
  org_id: "2",
  organization_name: "ScottyLabs",
};
const LINK = "https://calendar.google.com/calendar/ical/x/public/basic.ics";

function findEvents(link: string, isCourse = false) {
  render(
    <Providers>
      <ModalEventLink categories={[category]} isCourse={isCourse} onClose={vi.fn()} />
    </Providers>,
  );
  fireEvent.change(screen.getByLabelText(/link$/), { target: { value: link } });
  fireEvent.click(screen.getByRole("button", { name: "Find events" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

it("shows what a calendar holds, imports it, and says how many events came in", async () => {
  vi.mocked(previewCalendar).mockResolvedValue({
    name: "Origami",
    events: 12,
    too_old: 2,
    unreadable: 1,
    titles: ["GBM", "Paper fair"],
    lines: [],
  });
  vi.mocked(linkCalendar).mockResolvedValue({ id: 3 });
  vi.mocked(getImport)
    .mockResolvedValueOnce({ status: "syncing", events: 0 })
    .mockResolvedValue({ status: "ok", events: 12 });
  findEvents(LINK);

  expect(await screen.findByText("12 events: GBM, Paper fair...")).toBeInTheDocument();
  expect(screen.getByText("2 events older than a year will be skipped.")).toBeInTheDocument();
  expect(screen.getByText("1 event can't be imported.")).toBeInTheDocument();
  expect(linkCalendar).not.toHaveBeenCalled();
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  onTestFinished(() => void vi.useRealTimers());
  fireEvent.click(screen.getByRole("button", { name: "Import 12 events" }));
  await waitFor(() => expect(linkCalendar).toHaveBeenCalled());
  // It asks every second.
  for (const status of ["syncing", "ok"]) {
    expect(screen.queryByText(/added to/), status).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }

  expect(screen.getByText(/^12 events added to/)).toBeInTheDocument();
  expect(linkCalendar).toHaveBeenCalledWith(2, { url: LINK, category_id: 5 });
  expect(getImport).toHaveBeenCalledWith(2, 3);
});

it("shows the office hours of a course to check", async () => {
  const lines = ["Mon, Wed 6 - 9 PM, GHC 6501", "Tue 4 - 5 PM"];
  vi.mocked(previewCalendar).mockResolvedValue({
    name: "Office hours",
    events: 2,
    too_old: 0,
    unreadable: 0,
    titles: ["Office hours"],
    lines,
  });
  findEvents("https://www.cs.cmu.edu/~213/", true);
  expect(await screen.findByText("2 events")).toBeInTheDocument();
  expect(screen.getAllByRole("listitem").map((line) => line.textContent)).toEqual(lines);
});

it("says why a calendar cannot be read, and keeps the link", async () => {
  const refused = new ApiError(400, { error: "That calendar is private." });
  vi.mocked(previewCalendar).mockRejectedValue(refused);
  findEvents(LINK);

  await waitFor(() =>
    expect(screen.getByLabelText("Calendar link")).toHaveAccessibleDescription(
      "That calendar is private.",
    ),
  );
  expect(screen.getByLabelText("Calendar link")).toHaveValue(LINK);
});
