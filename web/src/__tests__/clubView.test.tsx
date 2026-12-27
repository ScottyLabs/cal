import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ClubView from "../app/components/host/ClubView";
import { api, ApiError } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { Session } from "../app/utils/session";
import type { OrgSummary, Series } from "../app/utils/types";
import { useAuth } from "../context/AuthContext";
import { useCalendar } from "../context/CalendarContext";
import { clubOf, series, session as classSession, sessionOf } from "./hosts";
import Providers from "../app/components/frame/Providers";

vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));
vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSchedule: vi.fn(),
}));

// oxlint-disable-next-line react-hooks/rules-of-hooks -- a mock, the same everywhere
const auth = useAuth() as { isSignedIn: boolean; signIn: () => void };
const Day = () => <output data-testid="day">{useCalendar().day}</output>;

type Options = { size?: "panel" | "page"; /** What the calendar knows. */ held?: Session[] };

function open(org: OrgSummary | Error, { size = "panel", held }: Options = {}) {
  vi.spyOn(api, "get").mockImplementation((path, config) => {
    if (path.endsWith("/summary")) {
      return org instanceof Error ? Promise.reject(org) : Promise.resolve({ data: org });
    }
    if (path !== "/calendar" || org instanceof Error) return Promise.resolve({ data: [] });
    const { start, end } = config!.params as { start: string; end: string };
    const sessions = held ?? org.upcoming.map((event) => sessionOf(event));
    return Promise.resolve({ data: sessions.filter(({ day }) => day >= start && day < end) });
  });
  return render(
    <Providers>
      <ClubView id={4} size={size} />
      <Day />
    </Providers>,
  );
}

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const rows = (heading: string) =>
  within(screen.getByRole("heading", { name: heading }).closest("section")!)
    .getAllByRole("listitem")
    .map((row) => row.textContent);
// Every Monday at 5 PM, each date an event of its own.
const weekly = (start: string, more: Partial<Series> = {}) =>
  series("Folding", start, { more_dates: 9, usual_days: [{ day: "MO", time: "17:00" }], ...more });

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-23T17:00:00Z"), toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  window.innerWidth = 1440;
  auth.isSignedIn = true;
  vi.mocked(getSchedule).mockResolvedValue({ schedule_id: 1, courses: [], clubs: [] });
});
afterEach(() => {
  auth.isSignedIn = true;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("what a club is", () => {
  it.each(["panel", "page"] as const)("says it in a %s, with where to join", async (size) => {
    open(clubOf(), { size });
    expect(await screen.findByText("We fold paper.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Origami Club" })).toBeInTheDocument();
    expect(screen.getByText("Social, Maker Activities")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Website" })).toHaveAttribute(
      "href",
      "https://origami.example",
    );
    expect(screen.getByRole("link", { name: "Join on TartanConnect" })).toBeInTheDocument();
    expect(await button("Is this your club?")).toBeInTheDocument();
  });

  it("does not offer to join a campus group", async () => {
    open(clubOf({ type: "GROUP" }));
    expect(await screen.findByRole("link", { name: "Website" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Join/ })).not.toBeInTheDocument();
    expect(await button("Is this your group?")).toBeInTheDocument();
  });

  it("is only a name and events for a person", async () => {
    const person = clubOf({ name: "Sam Lee", type: "PERSON", source: null, description: null });
    const { unmount } = open({ ...person, tags: [], website: null });
    expect(await button("Follow Sam Lee")).toBeInTheDocument();
    expect(screen.queryByText("S")).not.toBeInTheDocument();
    expect(screen.queryByText(/Is this your|From|About/)).not.toBeInTheDocument();
    unmount();
    open({ ...person, yours: true });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("button", { name: /Follow/ })).not.toBeInTheDocument();
  });

  it("folds a long description", async () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(300);
    open(clubOf());
    fireEvent.click(await button("Show more"));
    expect(screen.getByText("We fold paper.").className).not.toContain("line-clamp");
    expect(await button("Show less")).toHaveAttribute("aria-expanded", "true");
  });

  it("has a large logo on its page, and the usual one where there is none", async () => {
    const logo = "https://images.example/x/s2_logo.png";
    const { container } = open(clubOf({ logo }), { size: "page" });
    await screen.findByRole("heading", { level: 1 });
    const image = () => container.querySelector("header img");
    expect(image()).toHaveAttribute("src", "https://images.example/x/s3_logo.png");
    fireEvent.error(image()!);
    expect(image()).toHaveAttribute("src", logo);
    fireEvent.error(image()!);
    expect(image()).toBeNull();
  });
});

describe("what comes up", () => {
  it("says when, and how often", async () => {
    open(
      clubOf({
        upcoming: [
          series("Workshop", "2026-12-26T18:00:00Z"),
          weekly("2026-12-28T22:00:00Z"),
          series("Exhibition", "2027-03-30T16:00:00Z", { repeats: "weekly", more_dates: 3 }),
        ],
      }),
    );
    await button("Go to Exhibition, Tue, Mar 30");
    expect(rows("Upcoming events")).toEqual([
      "Sat\n26Workshop1 - 2 PMDH 1211Go",
      "Mon\n28Folding5 - 6 PM, most MondaysDH 1211Go",
      "Tue\nMar 30Exhibition12 - 1 PM, every weekDH 1211Go",
    ]);
  });

  it("goes to the next date", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: "" });
    const meeting = weekly("2026-12-28T22:00:00Z");
    open(clubOf({ upcoming: [meeting] }));
    fireEvent.click(await button("Go to Folding, Mon, Dec 28"));
    expect(await button("Going to Folding, Mon, Dec 28")).toBeInTheDocument();
    await waitFor(() => expect(put).toHaveBeenCalled());
    expect((put.mock.calls[0]![1] as { changes: unknown }).changes).toEqual([
      { event_id: meeting.event_id, day: "2026-12-28", going: true },
    ]);
  });

  it("leads to the event for a guest list, which says that the host sees who comes", async () => {
    const put = vi.spyOn(api, "put");
    const dinner = series("Dinner", "2026-12-26T18:00:00Z");
    open(clubOf({ upcoming: [dinner] }), { held: [sessionOf(dinner, { guest_list: true })] });
    fireEvent.click(await screen.findByRole("link", { name: "Sign up for Dinner, Sat, Dec 26" }));
    expect(window.location.search).toBe(`?open=event-${dinner.event_id}.2026-12-26`);
    expect(put).not.toHaveBeenCalled();
  });

  it("shows what the calendar leaves out, without a way to go", async () => {
    open(clubOf({ type: "DEPARTMENT", upcoming: [weekly("2026-12-28T22:00:00Z")] }), { held: [] });
    expect(await screen.findByRole("link", { name: /Folding/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Folding/ })).not.toBeInTheDocument();
  });

  it("brings the calendar to the next date, but not on a phone", async () => {
    const upcoming = [weekly("2027-01-18T22:00:00Z")];
    const { unmount } = open(clubOf({ upcoming }));
    await waitFor(() => expect(screen.getByTestId("day")).toHaveTextContent("2027-01-18"));
    unmount();
    window.innerWidth = 390;
    open(clubOf({ upcoming }));
    await button("Go to Folding, Mon, Jan 18");
    expect(screen.getByTestId("day")).toHaveTextContent("2026-12-23");
  });

  it("shows what a quiet club did lately", async () => {
    open(clubOf({ past: [series("Crane night", "2026-12-02T22:00:00Z")] }));
    expect(await screen.findByText(/^No upcoming events/)).toBeInTheDocument();
    expect(rows("Past events")).toEqual(["Dec 2Crane night"]);
  });
});

describe("the page", () => {
  const folding = weekly("2026-12-28T22:00:00Z");

  it("draws the week of the next event, with what the person has then", async () => {
    const other = classSession(50, "2026-12-28T13:00", {
      host_id: 9,
      host: "21-241 Matrices",
      section: "A",
      going: true,
    });
    open(clubOf({ upcoming: [folding] }), { size: "page", held: [sessionOf(folding), other] });
    expect(
      await screen.findByRole("link", { name: "Folding, Mon, Dec 28, 5 - 6 PM" }),
    ).toHaveAttribute("href", `/events/${folding.event_id}?day=2026-12-28`);
    const next = screen.getByRole("heading", { name: "Next" }).closest("section")!;
    await waitFor(() => expect(next).toHaveTextContent("You're free"));
    expect(next).toHaveTextContent("FoldingMonday, 5 - 6 PMMost MondaysDH 1211");
    expect(screen.getByText("21-241")).toBeInTheDocument();
    // A poster for each thing that comes up.
    expect(screen.getByRole("link", { name: "Folding, Mon, Dec 28, 5 PM" })).toBeInTheDocument();
  });

  it("is there for someone who is not signed in, who signs in to go", async () => {
    auth.isSignedIn = false;
    open(clubOf({ upcoming: [folding] }), { size: "page" });
    fireEvent.click(await button("Go to Folding, Mon, Dec 28"));
    expect(auth.signIn).toHaveBeenCalled();
    // The second is what anyone can see, so that a meeting is there on all its days.
    await waitFor(() =>
      expect(vi.mocked(api.get).mock.calls.map(([path]) => path)).toEqual([
        "/organizations/4/summary",
        "/calendar/campus",
      ]),
    );
    expect(screen.queryByText(/You are free|Overlaps/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Is this your/ })).not.toBeInTheDocument();
  });
});

describe("for its own people", () => {
  const people = { going: 3, waiting: 0, spots: null, is_listed: true };
  const dinner = (title: string, more: Partial<NonNullable<Series["people"]>> = {}) =>
    series(title, "2026-12-28T22:00:00Z", { people: { ...people, ...more } });
  const notes = (name: RegExp) =>
    screen.getAllByRole("link", { name }).map((poster) => poster.getAttribute("aria-label"));

  it("says how many go under each poster, and starts a new event for it", async () => {
    const upcoming = [
      dinner("Dinner"),
      dinner("Dinner 2", { going: 40, waiting: 6, spots: 40 }),
      dinner("Dinner 3", { going: 0, is_listed: false }),
    ];
    open(clubOf({ yours: true, followers: 214, upcoming }), { size: "page" });
    expect(await screen.findByText("214 followers")).toBeInTheDocument();
    expect(notes(/^Dinner.* 5 PM, /).map((name) => name!.split("5 PM, ")[1])).toEqual([
      "3 going",
      "40 of 40, 6 waiting",
      "Nobody yet, link only",
    ]);
    expect(await button("Manage")).toBeInTheDocument();
    fireEvent.click(await button("New event"));
    expect(window.location.search).toBe("?open=draft");
  });

  it("shows no trace of it to anyone else", async () => {
    open(clubOf({ upcoming: [folding()] }), { size: "page" });
    await screen.findByRole("heading", { level: 1 });
    for (const name of ["Manage", "New event"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByText(/follower|going|Nobody/)).not.toBeInTheDocument();
  });
});

const folding = () => weekly("2026-12-28T22:00:00Z");

describe("the address", () => {
  const course = clubOf({ type: "COURSE", name: "15-122 Principles of Imperative Computation" });

  it("sends a course to its own page, or opens it in the panel", async () => {
    const { unmount } = open(course, { size: "page" });
    await waitFor(() => expect(useRouter().replace).toHaveBeenCalledWith("/courses/15-122"));
    unmount();
    open(course);
    await waitFor(() => expect(window.location.search).toBe("?open=15-122"));
  });

  it("says that a club does not exist, and offers another try when it does not load", async () => {
    const { unmount } = open(new ApiError(404));
    expect(await screen.findByText("Club not found")).toBeInTheDocument();
    unmount();
    open(new Error("500"));
    const retry = await button("Try again");
    vi.mocked(api.get).mockResolvedValue({ data: clubOf() });
    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Origami Club" })).toBeInTheDocument();
  });
});
