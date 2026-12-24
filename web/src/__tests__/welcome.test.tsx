import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import Welcome from "../app/components/Welcome";
import { api } from "../app/utils/api/api";

let url = new URL("http://localhost/");

vi.unmock("~/context/AuthContext");
vi.mock("next/navigation", () => ({
  usePathname: () => url.pathname,
  useSearchParams: () => url.searchParams,
}));

const meeting = {
  title: "Folding night",
  start_datetime: "2027-01-22T01:00:00+00:00",
  end_datetime: "2027-01-22T02:00:00+00:00",
  is_all_day: false,
  event_timezone: "America/New_York",
  location: "See TartanConnect",
  org: "Origami Club",
};
const answers: Record<string, unknown> = {};

function open(path: string) {
  url = new URL(path, "http://localhost");
  render(<Welcome />);
}

beforeEach(() => {
  Object.assign(answers, {
    "/events/campus": { start: "2027-01-20", events: [meeting] },
    "/organizations/7/summary": { name: "Origami Club" },
    "/organizations/courses/15-122": { number: "15-122", name: "Imperative Computation" },
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(api, "get").mockImplementation((path) =>
    path in answers
      ? Promise.resolve({ data: answers[path] })
      : Promise.reject(new Error("Network Error")),
  );
});

it.each([
  ["/", "/"],
  ["/events", "/events"],
  ["/clubs/7?from=poster&n=1", "/clubs/7?from=poster&n=1"],
  ["/?login_error=expired", "/"],
  ["/events?login_error=expired&n=1", "/events?n=1"],
])("signing in from %s returns to %s", (opened, expected) => {
  open(opened);
  const href = screen.getByRole("link", { name: "Sign in with CMU" }).getAttribute("href")!;
  const signIn = new URL(href, url);
  expect(signIn.pathname).toBe("/api/auth/login");
  expect(signIn.searchParams.get("returnTo")).toBe(expected);
});

it.each([
  ["/clubs/7", "Sign in to open Origami Club"],
  ["/courses/15-122", "Sign in to open 15-122 Imperative Computation"],
])("says that signing in from %s opens it", async (path, line) => {
  open(path);
  const name = await screen.findByText(line.replace("Sign in to open ", ""), { selector: "span" });
  expect(name.parentElement).toHaveTextContent(line);
});

it.each([
  ["expired", "That sign-in took too long. Please try again."],
  ["access_denied", "Sign-in was cancelled."],
  ["callback", "Sign-in failed. Please try again."],
])("explains the login error %s", (reason, message) => {
  open(`/?login_error=${reason}`);
  expect(screen.getByRole("alert")).toHaveTextContent(message);
});

it("shows an event on its campus day, with its host and without a placeholder location", async () => {
  open("/");
  const event = (await screen.findByText("Folding night")).closest("li")!;
  expect(event).toHaveTextContent("Origami Club");
  expect(event).toHaveTextContent("8:00 - 9:00 PM");
  expect(event).not.toHaveTextContent("TartanConnect");
  // 1 AM UTC on Friday is Thursday evening in Pittsburgh.
  expect(event.closest("div")).toHaveTextContent(/^Thu21/);
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Jan 20 - 26");
});

it("gives the dates of an event that lasts for days, not its hours", async () => {
  const homecoming = {
    ...meeting,
    title: "Homecoming",
    start_datetime: "2027-01-22T05:05:00+00:00",
    end_datetime: "2027-01-25T04:55:00+00:00",
  };
  answers["/events/campus"] = { start: "2027-01-20", events: [homecoming] };
  open("/");
  const event = (await screen.findByText("Homecoming")).closest("li")!;
  expect(event).toHaveTextContent("Fri, Jan 22 - Sun, Jan 24");
});

it.each([
  ["nothing is scheduled", { start: "2027-01-20", events: [] }],
  ["the API is down", undefined],
])("leaves the week out when %s, and signing in still works", async (_, answer) => {
  if (answer) answers["/events/campus"] = answer;
  else delete answers["/events/campus"];
  open("/");
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "On campus" })).not.toBeInTheDocument(),
  );
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Sign in with CMU" })).toBeInTheDocument();
});
