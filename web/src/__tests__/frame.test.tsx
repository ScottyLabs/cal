import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PhoneTools } from "../app/components/frame/Account";
import Frame from "../app/components/frame/Frame";
import { api } from "../app/utils/api/api";
import { Providers } from "./test-utils";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

beforeEach(() => {
  vi.stubGlobal("innerWidth", 390);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(api, "get").mockResolvedValue({ data: [] });
});
afterEach(() => void vi.stubGlobal("innerWidth", 1280));

async function show(page: ReactNode) {
  render(
    <Providers>
      <Frame>{page}</Frame>
    </Providers>,
  );
  await act(async () => {});
}

const menu = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Account" }));
  return (await screen.findAllByRole("menuitem")).map((item) => item.textContent);
};

it("gives the calendar of a phone search, a new event, and everything the sidebar has", async () => {
  await show(<PhoneTools />);
  fireEvent.click(screen.getByRole("button", { name: "Search courses, clubs and events" }));
  fireEvent.keyDown(await screen.findByRole("combobox"), { key: "Escape" });

  expect(await menu()).toEqual([
    "New schedule",
    "Connect Google Calendar",
    "Upload events",
    "Send feedback",
    "system",
    "light",
    "dark",
    "Sign out",
  ]);
});

it("starts a new event from the calendar of a phone", async () => {
  await show(<PhoneTools />);
  fireEvent.click(screen.getByRole("button", { name: "Host an event" }));
  expect(window.location.search).toBe("?open=draft");
});

it("has the schedules and the theme in the sidebar of a wide screen, once", async () => {
  vi.stubGlobal("innerWidth", 1280);
  await show(<PhoneTools />);
  expect(screen.getAllByRole("button", { name: "Search courses, clubs and events" })).toHaveLength(
    1,
  );
  expect(screen.getByRole("button", { name: "Schedules" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Light or dark" })).toBeInTheDocument();
  expect(await menu()).toEqual([
    "Connect Google Calendar",
    "Upload events",
    "Send feedback",
    "Sign out",
  ]);
});

it("can create a schedule on every page of a phone", async () => {
  await show("Page");
  act(() => void window.dispatchEvent(new Event("createSchedule")));
  expect(await screen.findByRole("dialog", { name: "New schedule" })).toBeInTheDocument();
});

it("keeps the dialog of Google Calendar open when the window becomes a phone", async () => {
  vi.stubGlobal("innerWidth", 1280);
  await show("Page");
  fireEvent.click(screen.getByRole("button", { name: "Account" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Google Calendar$/ }));
  await screen.findByRole("dialog", { name: /Google Calendar/ });

  vi.stubGlobal("innerWidth", 390);
  act(() => void window.dispatchEvent(new Event("resize")));
  expect(screen.getByRole("dialog", { name: /Google Calendar/ })).toBeInTheDocument();
});
