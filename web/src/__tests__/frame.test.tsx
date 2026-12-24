import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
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

async function show(address: string) {
  window.history.replaceState(null, "", address);
  render(
    <Providers>
      <Frame>Page</Frame>
    </Providers>,
  );
  await screen.findByRole("button", { name: "New schedule" });
}

it.each([
  ["/", "Calendar"],
  ["/courses", "Courses"],
  ["/clubs", "Clubs"],
  ["/events", "Events"],
  ["/manager", "Manage"],
])("has search and the account on a phone at %s, under its title", async (address, title) => {
  await show(address);
  expect(screen.getByRole("banner")).toHaveTextContent(title);
  expect(screen.getByRole("button", { name: "Account" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Search courses, clubs and events" }));
  expect(await screen.findByRole("combobox")).toBeInTheDocument();
});

it.each([
  ["/courses/15-122", "Courses", "/courses"],
  ["/events/4?day=2027-01-21", "Events", "/events"],
])("leads from the page at %s to all %s", async (address, name, href) => {
  await show(address);
  const link = within(screen.getByRole("banner")).getByRole("link", { name });
  expect(link).toHaveAttribute("href", href);
});

it("keeps the dialog of Google Calendar open when the window becomes a phone", async () => {
  vi.stubGlobal("innerWidth", 1280);
  await show("/");
  fireEvent.click(screen.getByRole("button", { name: "Account" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Google Calendar$/ }));
  await screen.findByRole("dialog", { name: /Google Calendar/ });

  vi.stubGlobal("innerWidth", 390);
  act(() => void window.dispatchEvent(new Event("resize")));
  expect(screen.getByRole("dialog", { name: /Google Calendar/ })).toBeInTheDocument();
});
