import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "next-themes";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { Account, AccountProvider } from "../app/components/frame/Account";
import Providers from "../app/components/frame/Providers";
import { api } from "../app/utils/api/api";
import { useAuth } from "../context/AuthContext";

// jsdom has none either, and next-themes asks it for the system theme.
vi.stubGlobal("matchMedia", () => ({
  matches: false,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
}));

// oxlint-disable-next-line react-hooks/rules-of-hooks -- a mock, the same everywhere
const auth = useAuth();
const post = vi.spyOn(api, "post");

beforeEach(() => {
  post.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

function openMenu(hasEmail = false) {
  auth.dbUser!.has_email = hasEmail;
  render(
    <ThemeProvider attribute="class" defaultTheme="system">
      <Providers>
        <AccountProvider>
          <Account />
        </AccountProvider>
      </Providers>
    </ThemeProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /^Account/ }));
}

async function openFeedback() {
  openMenu();
  fireEvent.click(await screen.findByRole("menuitem", { name: "Send feedback" }));
  const box = await screen.findByRole("textbox", { name: "What can we improve?" });
  const send = screen.getByRole("button", { name: "Send" });
  return { send, write: (value: string) => fireEvent.change(box, { target: { value } }) };
}

it("goes from one theme to the next, and stays open for that", async () => {
  openMenu();
  const theme = await screen.findByRole("menuitem", { name: "Theme System" });
  for (const [name, isDark] of [
    ["Dark", true],
    ["Light", false],
    ["System", false],
  ] as const) {
    fireEvent.click(theme);
    expect(theme).toHaveAccessibleName(`Theme ${name}`);
    expect(document.documentElement.classList.contains("dark")).toBe(isDark);
  }
});

it("leads to the events of someone who has hosted under their own name", async () => {
  const me = useAuth().dbUser!;
  onTestFinished(() => void (me.host_id = undefined));
  openMenu();
  await screen.findByRole("menuitem", { name: "Find a time" });
  expect(screen.queryByText("You manage")).toBeNull();
  cleanup();
  me.host_id = 12;
  openMenu();
  expect(await screen.findByRole("menuitem", { name: "Your events" })).toHaveAttribute(
    "href",
    "/clubs/12",
  );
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
  window.history.replaceState(null, "", "/?open=15-122");
  const { send, write } = await openFeedback();
  write("Room is wrong");

  post.mockRejectedValueOnce(new Error("Network Error"));
  fireEvent.click(send);
  expect(send).toBeDisabled();
  expect(await screen.findByText("Couldn't send your feedback. Try again.")).toBeInTheDocument();
  expect(screen.getByRole("textbox")).toHaveValue("Room is wrong");

  post.mockResolvedValueOnce({ data: {} });
  fireEvent.click(send);
  expect(await screen.findByText("Feedback sent")).toBeInTheDocument();
  expect(post.mock.lastCall![1]).toEqual({ message: "Room is wrong", page: "/?open=15-122" });
  window.history.replaceState(null, "", "/");
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

describe("which emails I get", () => {
  const mine = { reminders: false, counts: true };
  const get = vi.spyOn(api, "get");
  const patch = vi.spyOn(api, "patch");
  const reminders = () => screen.findByRole("switch", { name: /^Event reminders/ });

  beforeEach(() => {
    get.mockReset().mockResolvedValue({ data: mine });
    patch.mockReset();
  });

  it("is not there to choose while no emails are sent", async () => {
    openMenu(false);
    await screen.findByRole("menuitem", { name: /^Sign out/ });
    expect(screen.queryByRole("menuitem", { name: "Email" })).not.toBeInTheDocument();
  });

  it("is saved at once", async () => {
    patch.mockImplementation(() => {
      get.mockResolvedValue({ data: { ...mine, reminders: true } });
      return Promise.resolve({ data: {} });
    });
    openMenu(true);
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
    openMenu(true);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Email" }));
    fireEvent.click(await reminders());
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save your change.");
    expect(await reminders()).toHaveAttribute("aria-checked", "false");
  });
});
