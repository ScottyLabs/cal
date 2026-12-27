import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { ThemeProvider } from "next-themes";
import { beforeEach, expect, it, vi } from "vitest";

import FollowButton from "../app/components/FollowButton";
import Shell from "../app/components/frame/Shell";
import { api } from "../app/utils/api/api";
import * as auth from "../context/AuthContext";
import { useSessions } from "../context/CalendarContext";

vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));

vi.stubGlobal("matchMedia", () => ({ matches: false, addListener() {}, removeListener() {} }));

const meeting = {
  id: 4,
  title: "Folding night",
  start_datetime: "2027-01-22T01:00:00+00:00",
  end_datetime: "2027-01-22T02:00:00+00:00",
  is_all_day: false,
  event_timezone: "America/New_York",
  location: "See TartanConnect",
  org_id: 9,
  org: "Origami Club",
  org_type: "CLUB",
  logo: "https://logo.test/origami.png",
};
const signIn = vi.fn();
let week: unknown;

function HostPage() {
  const { loading } = useSessions("2027-01-17", "2027-01-24");
  return (
    <>
      <h1>Origami Club</h1>
      <p>{loading ? "Loading" : "Loaded"}</p>
      <FollowButton orgId={9} name="Origami Club" />
    </>
  );
}

async function open(address: string) {
  window.history.replaceState(null, "", address);
  render(
    <ThemeProvider>
      <Shell>
        <HostPage />
      </Shell>
    </ThemeProvider>,
  );
  // The frame arrives by itself.
  await screen.findAllByRole("heading");
}

beforeEach(() => {
  signIn.mockReset();
  vi.spyOn(auth, "useAuth").mockReturnValue({
    user: null,
    dbUser: null,
    isSignedIn: false,
    signIn,
    signOut: vi.fn(),
  });
  week = { start: "2027-01-20", events: [meeting] };
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(api, "get")
    .mockReset()
    .mockImplementation((path) =>
      path === "/events/campus" && week
        ? Promise.resolve({ data: week })
        : Promise.reject(new Error("Network Error")),
    );
});

const returnTo = (link: HTMLElement) =>
  new URL(link.getAttribute("href")!, "http://localhost").searchParams.get("returnTo");

it.each([
  ["/", "/"],
  ["/week", "/week"],
  ["/manager?org=3", "/manager?org=3"],
  ["/?login_error=expired&n=1", "/?n=1"],
])("welcomes people at %s, and signing in returns to %s", async (address, expected) => {
  await open(address);
  expect(
    screen.getByRole("heading", { level: 1, name: "Everything happening at CMU" }),
  ).toBeInTheDocument();
  const signIns = screen.getAllByRole("link", { name: /^Sign in/ });
  expect(signIns.map(returnTo)).toEqual([expected]);
});

it.each([
  "/clubs/9?from=poster",
  "/courses/15-122",
  "/events/4?day=2027-01-21",
  "/clubs",
  "/nowhere",
])("shows the page at %s, with a way to sign in and come back", async (address) => {
  await open(address);
  expect(screen.getByRole("heading", { name: "Origami Club" })).toBeInTheDocument();
  expect(returnTo(screen.getByRole("link", { name: "Sign in" }))).toBe(address);
});

it("asks the API for nothing of a person who is not signed in, and following signs them in", async () => {
  await open("/clubs/9");
  expect(api.get).not.toHaveBeenCalled();
  expect(screen.getByText("Loaded")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Follow Origami Club" }));
  expect(signIn).toHaveBeenCalled();
});

it.each([
  ["expired", "Sign-in timed out. Try again."],
  ["access_denied", "Sign-in canceled."],
  ["callback", "Sign-in failed. Try again."],
])("explains the login error %s", async (reason, message) => {
  await open(`/?login_error=${reason}`);
  expect(screen.getByRole("alert")).toHaveTextContent(message);
});

it("says on any page why signing in failed", async () => {
  await open("/events?login_error=expired&n=1");
  expect(screen.getByRole("alert")).toHaveTextContent("Sign-in timed out. Try again.");
  expect(returnTo(screen.getByRole("link", { name: "Sign in" }))).toBe("/events?n=1");
});

it.each([
  ["/?open=event-4.2027-01-21", "/events/4?day=2027-01-21"],
  ["/events?open=club-9", "/clubs/9"],
  ["/?open=15-122.7.2027-02-05", "/courses/15-122"],
])("shows what was open in a link that a friend sent: %s", async (address, page) => {
  await open(address);
  expect(useRouter().replace).toHaveBeenCalledWith(page);
});

it("makes a poster of each event that opens its page, on its campus day", async () => {
  await open("/");
  // 1 AM UTC on Friday is Thursday evening in Pittsburgh.
  const poster = await screen.findByRole("link", {
    name: "Folding night, Thu, Jan 21, 8 PM, Origami Club",
  });
  expect(poster).toHaveAttribute("href", "/events/4?day=2027-01-21");
  expect(poster.querySelector("img")).toHaveAttribute("src", meeting.logo);
  expect(poster).not.toHaveTextContent("TartanConnect");
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("January 20 - 26");
});

it("makes one poster of what is on every day", async () => {
  const nextDay = {
    ...meeting,
    start_datetime: "2027-01-23T01:00:00+00:00",
    end_datetime: "2027-01-23T02:00:00+00:00",
  };
  week = { start: "2027-01-20", events: [meeting, nextDay, { ...meeting, id: 5, title: "Gala" }] };
  await open("/");
  const wall = screen.getByRole("region", { name: "On campus" });
  expect(await within(wall).findAllByRole("link")).toHaveLength(2);
});

it("gives an event that lasts for days its date, not hours", async () => {
  week = {
    start: "2027-01-20",
    events: [{ ...meeting, title: "Homecoming", end_datetime: "2027-01-25T04:55:00+00:00" }],
  };
  await open("/");
  expect(
    await screen.findByRole("link", { name: "Homecoming, Thu, Jan 21, Origami Club" }),
  ).toBeInTheDocument();
});

it.each([
  ["nothing is scheduled", { start: "2027-01-20", events: [] }],
  ["the API is down", undefined],
])("leaves the week out when %s, and signing in still works", async (_, answer) => {
  week = answer;
  await open("/");
  await waitFor(() =>
    expect(screen.queryByRole("region", { name: "On campus" })).not.toBeInTheDocument(),
  );
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Sign in with CMU" })).toBeInTheDocument();
});
