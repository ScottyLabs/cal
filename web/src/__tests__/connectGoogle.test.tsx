import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";

import { forgetAll } from "../app/data/store";
import { useConnectGoogle } from "../app/components/useConnectGoogle";
import {
  checkGoogleAuthStatus,
  chooseGoogleCalendars,
  fetchGoogleEvents,
  listGoogleCalendars,
  unauthorizeGoogle,
} from "../app/utils/api/googleCalendar";
import type { CalendarFields } from "../app/utils/types";
import { useWhenFree } from "../app/hooks/useWhenFree";
import { useOwnEvents } from "../context/GoogleContext";
import { ToastProvider } from "../context/ToastContext";
import Providers from "../app/components/frame/Providers";

vi.mock("../app/utils/api/googleCalendar", () => ({
  checkGoogleAuthStatus: vi.fn(),
  chooseGoogleCalendars: vi.fn(),
  fetchGoogleEvents: vi.fn(),
  listGoogleCalendars: vi.fn(),
  unauthorizeGoogle: vi.fn(),
}));

const calendar = (id: string, extra = {}) => ({ id, summary: id, ...extra }) as CalendarFields;

function Entry() {
  const { modals, label, open } = useConnectGoogle();
  const [weeks, setWeeks] = useState(["2027-01-17"]);
  const gcalEvents = useOwnEvents(weeks);
  return (
    <>
      <button onClick={open}>{label}</button>
      <button onClick={() => setWeeks(["2027-01-24"])}>Next week</button>
      <p data-testid="events">{gcalEvents.map((event) => event.title).join()}</p>
      <p data-testid="free">{useWhenFree()}</p>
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
        id,
        busy: true,
        title: `from ${id}`,
        start: "2027-01-20",
        end: "2027-01-21",
        calendarId: id,
      })),
      failed: [],
    }),
  );
  vi.mocked(unauthorizeGoogle)
    .mockReset()
    .mockImplementation(() => {
      vi.mocked(checkGoogleAuthStatus).mockResolvedValue({ authorized: false, expired: false });
      return Promise.resolve();
    });
});

it("shows the primary calendar until others are chosen, also on another device", async () => {
  // As the server keeps it.
  let shown: string[] | null = null;
  vi.mocked(checkGoogleAuthStatus).mockImplementation(async () => ({
    authorized: true,
    expired: false,
    shown,
  }));
  vi.mocked(chooseGoogleCalendars).mockImplementation(async (ids) => {
    shown = ids;
    return {} as never;
  });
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
  forgetAll();
  localStorage.clear();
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

it("asks only for the weeks that are shown", async () => {
  vi.mocked(fetchGoogleEvents).mockClear();
  show();
  await waitFor(() => expect(screen.getByTestId("free")).toHaveTextContent("known"));
  const own = ["me@andrew.cmu.edu"];
  expect(vi.mocked(fetchGoogleEvents).mock.calls).toEqual([
    [own, { start: "2027-01-16", end: "2027-01-25" }],
  ]);
  fireEvent.click(screen.getByRole("button", { name: "Next week" }));
  // Until then, that nothing is there does not mean that they are free.
  expect(screen.getByTestId("free")).toHaveTextContent("loading");
  await waitFor(() => expect(screen.getByTestId("free")).toHaveTextContent("known"));
  expect(vi.mocked(fetchGoogleEvents).mock.lastCall).toEqual([
    own,
    { start: "2027-01-23", end: "2027-02-01" },
  ]);
  // What was opened from the week before is still there.
  expect(screen.getByTestId("events")).toHaveTextContent(/^from me@andrew.cmu.edu$/);
});

it("knows when they are free only with the events of every calendar, and says so once", async () => {
  vi.mocked(fetchGoogleEvents).mockResolvedValueOnce({
    events: [],
    failed: ["me@andrew.cmu.edu"],
  });
  show();
  expect(screen.getByTestId("free")).toHaveTextContent("loading");
  expect(await screen.findByText("Couldn't load your Google events")).toBeInTheDocument();
  expect(screen.getByTestId("free")).toHaveTextContent("failed");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.getByTestId("free")).toHaveTextContent("known"));
  expect(screen.queryByText("Couldn't load your Google events")).not.toBeInTheDocument();
});

it("follows what changes in Google, for someone who comes back to the page", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  show();
  await waitFor(() => expect(screen.getByTestId("events")).not.toBeEmptyDOMElement());
  vi.mocked(fetchGoogleEvents).mockResolvedValue({ events: [], failed: [] });
  vi.setSystemTime(Date.now() + 5 * 60_000);
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  await waitFor(() => expect(screen.getByTestId("events")).toBeEmptyDOMElement());
  vi.useRealTimers();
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
  fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
  expect(await screen.findByRole("button", { name: "Connect" })).toBeInTheDocument();
  expect(unauthorizeGoogle).toHaveBeenCalledOnce();
});

it("offers another try when Google cannot be reached", async () => {
  vi.mocked(listGoogleCalendars).mockRejectedValueOnce(new Error("500"));
  show();
  await openDialog("Google Calendar");
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("Couldn't reach Google Calendar.");
  fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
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
