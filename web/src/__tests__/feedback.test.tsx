import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import FeedbackList from "../app/manager/FeedbackList";
import { api } from "../app/utils/api/api";
import Providers from "../app/components/frame/Providers";

const sent = (id: number, message: string, page: string) => ({
  id,
  message,
  page,
  sent: "2027-01-12T15:00:00Z",
  name: "Amy Lin",
  email: "amy@andrew.cmu.edu",
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(api, "get").mockResolvedValue({
    data: [
      sent(2, "Wrong room", "event 5, Game night, 2027-01-14"),
      sent(1, "Nice colors", "/clubs"),
    ],
  });
});

const show = () =>
  render(
    <Providers>
      <FeedbackList />
    </Providers>,
  );
const done = () => screen.getAllByRole("button", { name: /^Mark feedback from .* as done$/ });

it("leads to what the feedback is about", async () => {
  show();
  expect(await screen.findByRole("link", { name: "Game night" })).toHaveAttribute(
    "href",
    "/events/5?day=2027-01-14",
  );
  expect(screen.getByRole("link", { name: "/clubs" })).toHaveAttribute("href", "/clubs");
});

it("takes off what is done, and puts it back when that fails", async () => {
  const post = vi.spyOn(api, "post").mockResolvedValueOnce({ data: {} });
  show();
  await screen.findByText("Wrong room");
  fireEvent.click(done()[0]!);
  await waitFor(() => expect(screen.queryByText("Wrong room")).not.toBeInTheDocument());
  expect(post.mock.lastCall![0]).toBe("/feedback/2/done");

  post.mockRejectedValueOnce(new Error("Network Error"));
  fireEvent.click(done()[0]!);
  expect(await screen.findByText("Couldn't save your change. Try again.")).toBeInTheDocument();
  expect(screen.getByText("Nice colors")).toBeInTheDocument();
});
