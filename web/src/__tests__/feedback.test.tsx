import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import FeedbackModal from "../app/components/FeedbackModal";
import FeedbackList from "../app/manager/FeedbackList";
import { api } from "../app/utils/api/api";
import Providers from "../app/components/frame/Providers";

const sent = (id: number, message: string, page: string, is_unsafe = false) => ({
  id,
  message,
  page,
  is_unsafe,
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

it("says which report the hosts were not told of", async () => {
  vi.spyOn(api, "get").mockResolvedValue({
    data: [sent(3, "They threatened me", "event 5, Game night, 2027-01-14", true)],
  });
  show();
  expect(await screen.findByText("Inappropriate or unsafe.")).toBeInTheDocument();
});

it.each([
  {
    kind: /^Wrong details/,
    is_unsafe: false,
    goes: "This goes to KGB without your name, and to the CMU Cal team with your name.",
  },
  {
    kind: /^Inappropriate or unsafe/,
    is_unsafe: true,
    goes: "This goes only to the CMU Cal team, with your name.",
  },
])("sends a report where it says: $goes", async ({ kind, is_unsafe, goes }) => {
  const post = vi.spyOn(api, "post").mockReset().mockResolvedValue({ data: {} });
  const event = { event_id: 5, day: "2027-01-14", hosts: "KGB" };
  const about = { what: "event", page: "event 5, Game night, 2027-01-14", event };
  render(
    <Providers>
      <FeedbackModal about={about} onClose={() => undefined} />
    </Providers>,
  );
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Look at this" } });
  // Nobody sends the one by mistake as the other.
  expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  expect(screen.queryByText(/^This goes/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: kind }));
  expect(screen.getByText(/^This goes/)).toHaveTextContent(goes);
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(post).toHaveBeenCalledOnce());
  expect(post.mock.lastCall![1]).toMatchObject({ event_id: 5, is_unsafe });
});
