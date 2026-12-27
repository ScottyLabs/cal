import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import { beforeEach, describe, expect, it, vi } from "vitest";

import UserMenu from "../app/components/UserMenu";
import { api } from "../app/utils/api/api";
import { ToastProvider } from "../context/ToastContext";

// jsdom has none either, and next-themes asks it for the system theme.
vi.stubGlobal("matchMedia", () => ({
  matches: false,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
}));

const post = vi.spyOn(api, "post");

beforeEach(() => {
  post.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

const google = { label: "Connect Google Calendar", loading: false, open: vi.fn() };

function openMenu(canManage: boolean, schedules?: ReactNode) {
  render(
    <ThemeProvider attribute="class" defaultTheme="system">
      <ToastProvider>
        <UserMenu canManage={canManage} onHost={vi.fn()} google={google} schedules={schedules} />
      </ToastProvider>
    </ThemeProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Account" }));
}

async function openFeedback() {
  openMenu(false);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Send feedback" }));
  const box = await screen.findByRole("textbox", { name: "What can we improve?" });
  const send = screen.getByRole("button", { name: "Send" });
  return { send, write: (value: string) => fireEvent.change(box, { target: { value } }) };
}

it("offers managing only to those who can", async () => {
  openMenu(false);
  await screen.findByRole("menuitem", { name: "Sign out" });
  expect(
    screen.queryByRole("menuitem", { name: "Manage clubs and courses" }),
  ).not.toBeInTheDocument();
  cleanup();

  openMenu(true);
  const manage = await screen.findByRole("menuitem", { name: "Manage clubs and courses" });
  expect(manage).toHaveAttribute("href", "/manager");
});

it("switches the theme on a phone and marks the chosen one", async () => {
  openMenu(false, "Schedules");
  const system = await screen.findByRole("menuitem", { name: "system" });
  expect(system).toHaveAttribute("aria-current", "true");

  fireEvent.click(screen.getByRole("menuitem", { name: "dark" }));
  expect(document.documentElement).toHaveClass("dark");
  fireEvent.click(screen.getByRole("button", { name: "Account" }));
  const dark = await screen.findByRole("menuitem", { name: "dark" });
  expect(dark).toHaveAttribute("aria-current", "true");
});

it("only sends a message of 1 to 2000 characters", async () => {
  const { send, write } = await openFeedback();
  expect(send).toBeDisabled();
  write("  ");
  expect(send).toBeDisabled();
  write("x".repeat(2001));
  expect(send).toBeDisabled();
  expect(screen.getByText("2001 / 2000 characters")).toBeInTheDocument();
  write("x".repeat(2000));
  expect(send).toBeEnabled();
});

it("keeps the message after a failure, then says that it is sent and closes", async () => {
  const { send, write } = await openFeedback();
  write("Room is wrong");

  post.mockRejectedValueOnce(new Error("Network Error"));
  fireEvent.click(send);
  expect(send).toBeDisabled();
  expect(await screen.findByText("Couldn't send it. Try again.")).toBeInTheDocument();
  expect(screen.getByRole("textbox")).toHaveValue("Room is wrong");

  post.mockResolvedValueOnce({ data: {} });
  fireEvent.click(send);
  expect(await screen.findByText("Feedback sent")).toBeInTheDocument();
  expect(post).toHaveBeenLastCalledWith("/feedback", { message: "Room is wrong", page: "/" });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("says how many people wait for an answer", async () => {
  render(
    <ThemeProvider attribute="class">
      <ToastProvider>
        <UserMenu canManage requests={2} onHost={vi.fn()} google={google} />
      </ToastProvider>
    </ThemeProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Account, 2 to review" }));
  expect(
    await screen.findByRole("menuitem", { name: /^Manage clubs and courses.*2 to review/ }),
  ).toHaveAttribute("href", "/manager");
});

describe("which emails I get", () => {
  const mine = { reminders: false, counts: true, is_on: true };
  const get = vi.spyOn(api, "get");
  const patch = vi.spyOn(api, "patch");
  const reminders = () => screen.findByRole("switch", { name: /^Tomorrow's events/ });

  function open(hasEmail: boolean) {
    render(
      <ThemeProvider attribute="class">
        <ToastProvider>
          <UserMenu canManage={false} onHost={vi.fn()} google={google} hasEmail={hasEmail} />
        </ToastProvider>
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
  }

  beforeEach(() => {
    get.mockReset().mockResolvedValue({ data: mine });
    patch.mockReset();
  });

  it("is not there to choose while no emails are sent", async () => {
    open(false);
    await screen.findByRole("menuitem", { name: "Sign out" });
    expect(screen.queryByRole("menuitem", { name: "Email" })).not.toBeInTheDocument();
  });

  it("is saved at once", async () => {
    patch.mockResolvedValue({ data: { ...mine, reminders: true } });
    open(true);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Email" }));
    expect(await reminders()).toHaveAttribute("aria-checked", "false");
    // Nobody hears of the weekly one while the API does not have it.
    expect(screen.getAllByRole("switch")).toHaveLength(2);
    fireEvent.click(await reminders());
    expect(await reminders()).toHaveAttribute("aria-checked", "true");
    expect(patch).toHaveBeenCalledWith("/me/emails", { reminders: true });
  });

  it("is as before when it could not be saved", async () => {
    patch.mockRejectedValue(new Error("Network Error"));
    open(true);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Email" }));
    fireEvent.click(await reminders());
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save your change.");
    expect(await reminders()).toHaveAttribute("aria-checked", "false");
  });
});
