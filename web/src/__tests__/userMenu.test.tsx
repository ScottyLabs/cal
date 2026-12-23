import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import UserMenu from "../app/components/UserMenu";
import { api } from "../app/utils/api/api";

// jsdom has none, and the menu measures its button with one.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const post = vi.spyOn(api, "post");

beforeEach(() => {
  post.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

async function openFeedback() {
  render(<UserMenu showAdminDashboard={false} onOpenAdminDashboard={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Send feedback" }));
  const box = await screen.findByRole("textbox", { name: "Feedback" });
  const send = screen.getByRole("button", { name: "Send" });
  return { send, write: (value: string) => fireEvent.change(box, { target: { value } }) };
}

it("only sends a message of 1 to 2000 characters", async () => {
  const { send, write } = await openFeedback();
  expect(send).toBeDisabled();
  write("  ");
  expect(send).toBeDisabled();
  write("x".repeat(2001));
  expect(send).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("2001 of 2000 characters");
  write("x".repeat(2000));
  expect(send).toBeEnabled();
});

it("keeps the message after a failure, then says thanks and closes", async () => {
  const { send, write } = await openFeedback();
  write("Room is wrong");

  post.mockRejectedValueOnce(new Error("Network Error"));
  fireEvent.click(send);
  expect(send).toBeDisabled();
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not send. Try again.");
  expect(screen.getByRole("textbox")).toHaveValue("Room is wrong");

  post.mockResolvedValueOnce({ data: {} });
  fireEvent.click(send);
  expect(await screen.findByText("Thanks")).toBeInTheDocument();
  expect(post).toHaveBeenLastCalledWith(
    "/users/feedback",
    { message: "Room is wrong", page: "/" },
    undefined,
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), {
    timeout: 2500,
  });
});
