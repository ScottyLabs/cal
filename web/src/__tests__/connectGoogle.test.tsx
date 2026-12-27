import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { useConnectGoogle } from "../app/components/useConnectGoogle";
import {
  checkGoogleAuthStatus,
  fetchGoogleEvents,
  listGoogleCalendars,
  unauthorizeGoogle,
} from "../app/utils/api/googleCalendar";
import type { CalendarFields } from "../app/utils/types";
import { useGcalEvents } from "../context/GCalEventsContext";
import { ToastProvider } from "../context/ToastContext";
import Providers from "../app/components/frame/Providers";

vi.mock("../app/utils/api/googleCalendar", () => ({
  checkGoogleAuthStatus: vi.fn(),
  fetchGoogleEvents: vi.fn(),
  listGoogleCalendars: vi.fn(),
  unauthorizeGoogle: vi.fn(),
}));

const calendar = (id: string, extra = {}) => ({ id, summary: id, ...extra }) as CalendarFields;

function Entry() {
  const { modals, loading, label, open } = useConnectGoogle();
  const { gcalEvents } = useGcalEvents();
  return (
    <>
      <button onClick={open} disabled={loading}>
        {label}
      </button>
      <p data-testid="events">{gcalEvents.map((event) => event.title).join()}</p>
      {modals}
    </>
  );
}

const show = () =>
  render(
    <ToastProvider>
      <Providers>
        <Entry />
      </Providers>
    </ToastProvider>,
  );
const openDialog = async (label: string) =>
  fireEvent.click(await screen.findByRole("button", { name: label }));

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(checkGoogleAuthStatus).mockResolvedValue({ authorized: true, expired: false });
  vi.mocked(listGoogleCalendars).mockResolvedValue([
    calendar("Holidays", { accessRole: "reader" }),
    calendar("me@andrew.cmu.edu", { primary: true, accessRole: "owner" }),
  ]);
  vi.mocked(fetchGoogleEvents).mockImplementation((ids) =>
    Promise.resolve({
      events: ids.map((id) => ({
        title: `from ${id}`,
        start: "2027-01-20",
        end: "2027-01-21",
        calendarId: id,
      })),
      failed: 0,
    }),
  );
  vi.mocked(unauthorizeGoogle).mockReset().mockResolvedValue(undefined);
});

it("explains the connection before leaving for Google", async () => {
  vi.mocked(checkGoogleAuthStatus).mockResolvedValue({ authorized: false, expired: false });
  show();
  await openDialog("Connect Google Calendar");
  expect(screen.getByText("Sync to Google Calendar")).toBeInTheDocument();
  expect(screen.getByText("Show your Google events")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Connect" })).toBeInTheDocument();
});

it("shows the primary calendar until others are chosen, and remembers the choice", async () => {
  const { unmount } = show();
  await waitFor(() =>
    expect(screen.getByTestId("events")).toHaveTextContent(/^from me@andrew.cmu.edu$/),
  );
  await openDialog("Google Calendar");
  // CMUCal's own calendar only holds copies of what is already shown.
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);

  fireEvent.click(screen.getByRole("checkbox", { name: "Holidays" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "me@andrew.cmu.edu" }));
  await waitFor(() => expect(screen.getByTestId("events")).toHaveTextContent(/^from Holidays$/));

  unmount();
  show();
  await waitFor(() => expect(screen.getByTestId("events")).toHaveTextContent(/^from Holidays$/));
});

it("shows the primary one when those chosen before are of another account", async () => {
  localStorage.setItem("googleCalendars:test-sub", JSON.stringify(["someone-else@cmu.edu"]));
  show();
  await waitFor(() =>
    expect(screen.getByTestId("events")).toHaveTextContent(/^from me@andrew.cmu.edu$/),
  );
});

it("says so when a calendar is missing", async () => {
  vi.mocked(fetchGoogleEvents).mockResolvedValue({ events: [], failed: 1 });
  show();
  expect(await screen.findByText("Couldn't load some of your Google events")).toBeInTheDocument();
});

it("opens the choice of calendars on the way back from Google, once", async () => {
  window.history.replaceState({}, "", "/explore?q=chess&justConnected=true");
  show();
  expect(await screen.findByRole("checkbox", { name: "Holidays" })).toBeInTheDocument();
  expect(window.location.search).toBe("?q=chess");
});

it("says so when the person comes back without connecting", async () => {
  window.history.replaceState({}, "", "/?justConnected=true");
  vi.mocked(checkGoogleAuthStatus).mockResolvedValue({ authorized: false, expired: false });
  show();
  expect(await screen.findByText("Google Calendar wasn't connected.")).toBeInTheDocument();
});

it("reports an expired connection, and lets the person end it", async () => {
  vi.mocked(checkGoogleAuthStatus).mockResolvedValue({ authorized: false, expired: true });
  show();
  expect(await screen.findByText("Google Calendar stopped syncing")).toBeInTheDocument();
  await openDialog("Reconnect Google Calendar");
  fireEvent.click(screen.getByRole("button", { name: "Stop syncing" }));
  expect(await screen.findByRole("button", { name: "Connect" })).toBeInTheDocument();
  expect(unauthorizeGoogle).toHaveBeenCalledOnce();
});

it("offers another try when Google cannot be reached", async () => {
  vi.mocked(listGoogleCalendars).mockRejectedValueOnce(new Error("500"));
  show();
  await openDialog("Google Calendar");
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn't reach Google Calendar.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("checkbox", { name: "Holidays" })).toBeInTheDocument();
});

it("stays connected and says so when disconnecting fails, then clears the events", async () => {
  vi.mocked(unauthorizeGoogle).mockRejectedValueOnce(new Error("502"));
  show();
  await waitFor(() => expect(screen.getByTestId("events")).not.toBeEmptyDOMElement());
  await openDialog("Google Calendar");
  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  expect(await screen.findByText("Couldn't disconnect. Try again.")).toBeInTheDocument();
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);

  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  expect(await screen.findByText(/^Disconnected\./)).toBeInTheDocument();
  expect(screen.getByTestId("events")).toBeEmptyDOMElement();
});
