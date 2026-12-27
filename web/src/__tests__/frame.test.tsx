import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PhoneAccount } from "../app/components/frame/Account";
import Frame from "../app/components/frame/Frame";
import { api } from "../app/utils/api/api";
import Providers from "../app/components/frame/Providers";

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

it("gives a page on a phone everything the bottom of the sidebar has", async () => {
  await show(<PhoneAccount />);
  expect(await menu()).toEqual([
    "Add to another calendar",
    "Share your week",
    "Connect Google Calendar",
    "Host an event",
    "Focus",
    "Send feedback",
    "system",
    "light",
    "dark",
    "Sign out",
  ]);
});

it("has the schedules and the theme in the sidebar of a wide screen, once", async () => {
  vi.stubGlobal("innerWidth", 1280);
  await show(<PhoneAccount />);
  expect(screen.getAllByRole("button", { name: "Search courses, clubs and events" })).toHaveLength(
    1,
  );
  expect(await screen.findByRole("button", { name: "Schedule: Spring 2027" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Toggle dark mode" })).toBeInTheDocument();
  expect(await menu()).toEqual([
    "Connect Google Calendar",
    "Host an event",
    "Campus screen",
    "Send feedback",
    "Sign out",
  ]);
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

it("leads the people of a club to its page, with who waits for an answer", async () => {
  vi.stubGlobal("innerWidth", 1280);
  vi.mocked(api.get).mockImplementation((path) => {
    const answers: Record<string, object[]> = {
      "/me/organizations": [{ id: 4, name: "Origami Club", type: "CLUB" }],
      "/claims": [{ id: 1, org_id: 4 }],
    };
    return Promise.resolve({ data: answers[path] ?? [] });
  });
  await show("Page");
  fireEvent.click(await screen.findByRole("button", { name: "Account, 1 to review" }));
  const item = await screen.findByRole("menuitem", { name: /^Manage Origami Club.*1 to review/ });
  expect(item).toHaveAttribute("href", "/clubs/4?open=manage-4");
});
