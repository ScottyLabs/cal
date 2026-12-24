import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import OrgLayout from "../app/(calendar)/clubs/[id]/layout";
import ClubPage from "../app/(calendar)/clubs/[id]/page";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { Session } from "../app/utils/session";
import type { OrgSummary, Series } from "../app/utils/types";
import { useCalendar } from "../context/CalendarContext";
import { Providers } from "./test-utils";

// The formats of calendarUtils keep the timezone they were made in.
vi.hoisted(() => vi.stubEnv("TZ", "America/New_York"));

const replace = vi.fn();
const notFound = vi.fn();
const router = { replace };
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "4" }),
  usePathname: () => "/clubs/4",
  useRouter: () => router,
  notFound: () => notFound() as unknown,
}));
vi.mock("../app/utils/api/schedules", () => ({ getSchedule: vi.fn() }));

const NOW = new Date("2026-12-23T17:00:00Z");
let id = 0;

const series = (title: string, start: string, more: Partial<Series> = {}): Series => ({
  event_id: ++id,
  day: start.slice(0, 10),
  title,
  start_datetime: start,
  end_datetime: new Date(Date.parse(start) + 3600_000).toISOString(),
  is_all_day: false,
  event_timezone: "America/New_York",
  location: "DH 1211",
  source_url: null,
  repeats: null,
  more_dates: 0,
  usual_days: [],
  ...more,
});
// Every Monday at 5 PM, each date an event of its own.
const weekly = (start: string, more: Partial<Series> = {}) =>
  series("Folding", start, { more_dates: 9, usual_days: [{ day: "MO", time: "17:00" }], ...more });

const club: OrgSummary = {
  org_id: 4,
  name: "Origami Club",
  type: "CLUB",
  description: "We fold paper.",
  tags: ["Social", "Maker Activities"],
  website: "https://origami.example",
  join_url: "https://tartanconnect.cmu.edu/club_signup?club_id=1",
  managed: false,
  source: "TartanConnect",
  yours: false,
  claimed: false,
  logo: null,
  upcoming: [],
  past: [],
};

const toSession = (event: Series): Session => ({
  event_id: event.event_id,
  day: event.start_datetime.slice(0, 10),
  title: event.title,
  start: event.start_datetime,
  end: event.end_datetime,
  all_day: event.is_all_day,
  timezone: event.event_timezone,
  location: event.location,
  host_id: 4,
  host: club.name,
  kind: "event",
  repeats: event.more_dates ? "weekly" : null,
  going: false,
  every: false,
});

const Day = () => <output data-testid="day">{useCalendar().day}</output>;

/** `held`: what the calendar API knows, all of `upcoming` when left out. */
function open(summary: OrgSummary | Error, held?: Session[]) {
  vi.spyOn(api, "get").mockImplementation((path, config) => {
    if (path.endsWith("/summary")) {
      return summary instanceof Error
        ? Promise.reject(summary)
        : Promise.resolve({ data: summary });
    }
    if (path !== "/calendar/" || summary instanceof Error) return Promise.resolve({ data: [] });
    const { start, end } = config!.params as { start: string; end: string };
    const sessions = held ?? summary.upcoming.map(toSession);
    return Promise.resolve({ data: sessions.filter(({ day }) => day >= start && day < end) });
  });
  render(
    <Providers>
      <ClubPage />
      <Day />
    </Providers>,
  );
}

const button = (name: string | RegExp) => screen.findByRole("button", { name });
const rows = (heading: string) =>
  within(screen.getByRole("heading", { name: heading }).closest("section")!).getAllByRole(
    "listitem",
  );

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  window.innerWidth = 1440;
  replace.mockClear();
  notFound.mockClear();
  vi.mocked(getSchedule).mockResolvedValue({ schedule_id: 1, courses: [], clubs: [] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("what a club is", () => {
  it("says it, with where to read more and to join", async () => {
    open(club);
    expect(await screen.findByText("We fold paper.")).toBeInTheDocument();
    expect(screen.getByText("Social, Maker Activities")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Website" })).toHaveAttribute("href", club.website);
    expect(screen.getByRole("link", { name: "Join on TartanConnect" })).toHaveAttribute(
      "href",
      club.join_url,
    );
  });

  it("does not offer to join a campus group", async () => {
    open({ ...club, type: "GROUP" });
    expect(await screen.findByRole("link", { name: "Website" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Join/ })).not.toBeInTheDocument();
  });

  it("folds a long description", async () => {
    vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(300);
    open(club);
    const more = await button("More");
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("We fold paper.")).toHaveClass("line-clamp-5");
    fireEvent.click(more);
    expect(screen.getByText("We fold paper.")).not.toHaveClass("line-clamp-5");
    expect(await button("Less")).toHaveAttribute("aria-expanded", "true");
  });

  it("can be followed", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open(club);
    const follow = await button("Follow Origami Club");
    await waitFor(() => expect(follow).toBeEnabled());
    vi.mocked(getSchedule).mockResolvedValue({
      schedule_id: 1,
      courses: [],
      clubs: [{ org_id: 4, name: club.name }],
    });
    fireEvent.click(follow);
    expect(await button("Following Origami Club")).toHaveAttribute("aria-pressed", "true");
    expect(post.mock.calls[0]!.slice(0, 2)).toEqual([
      "/users/add_org_to_schedule",
      { schedule_id: 1, org_id: 4 },
    ]);
  });

  it("asks for a schedule first when there is none", async () => {
    vi.mocked(getSchedule).mockResolvedValue({ courses: [], clubs: [] });
    const create = vi.fn();
    window.addEventListener("createSchedule", create, { once: true });
    open(club);
    const follow = await button("Follow Origami Club");
    await waitFor(() => expect(follow).toBeEnabled());
    fireEvent.click(follow);
    expect(create).toHaveBeenCalled();
  });
});

describe("what a club holds", () => {
  it("says a weekly meeting once, before single dates", async () => {
    const workshop = series("Workshop", "2026-12-26T18:00:00Z");
    open({ ...club, upcoming: [workshop, weekly("2026-12-28T22:00:00Z")] });
    await button("Go to Workshop, Sat, Dec 26");
    expect(rows("Coming up").map((row) => row.textContent)).toEqual([
      "FoldingMost Mondays, 5 PMEvery weekNext: Mon, 5 PMDH 1211Go",
      "Dec 26WorkshopSat, 1:00 - 2:00 PM, DH 1211Go",
    ]);
  });

  it("goes to the next date, or to every one", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: "" });
    const meeting = weekly("2026-12-28T22:00:00Z");
    open({ ...club, upcoming: [meeting] });

    fireEvent.click(await button("Go to Folding, Mon, Dec 28"));
    expect(await button("Going to Folding, Mon, Dec 28")).toBeInTheDocument();
    expect(await button("Every week, Folding")).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(await button("Every week, Folding"));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
    expect(put.mock.calls.map(([, body]) => (body as { changes: unknown }).changes)).toEqual([
      [{ event_id: meeting.event_id, day: "2026-12-28", going: true }],
      [{ event_id: meeting.event_id, going: true }],
    ]);
  });

  it("can go to a date that is months away", async () => {
    open({
      ...club,
      upcoming: [
        series("Social", "2026-12-28T22:00:00Z"),
        series("Exhibition", "2027-03-30T16:00:00Z"),
      ],
    });
    expect(await button("Go to Social, Mon, Dec 28")).toBeInTheDocument();
    expect(await button("Go to Exhibition, Tue, Mar 30")).toBeInTheDocument();
  });

  it("shows what the calendar leaves out, without a way to go", async () => {
    open({ ...club, type: "DEPARTMENT", upcoming: [weekly("2026-12-28T22:00:00Z")] }, []);
    expect(await screen.findByText("Next: Mon, 5 PM")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Folding/ })).not.toBeInTheDocument();
  });

  it("brings the calendar to the next date", async () => {
    open({ ...club, upcoming: [weekly("2027-01-18T22:00:00Z")] });
    await waitFor(() => expect(screen.getByTestId("day")).toHaveTextContent("2027-01-18"));
  });

  it("leaves the calendar alone on a phone, where it is another page", async () => {
    window.innerWidth = 390;
    open({ ...club, upcoming: [weekly("2027-01-18T22:00:00Z")] });
    await button("Go to Folding, Mon, Jan 18");
    expect(screen.getByTestId("day")).toHaveTextContent("2026-12-23");
  });

  it("leaves the calendar at today for something that is on now", async () => {
    const sale = series("Merch", "2026-09-04T13:00:00Z", { end_datetime: "2027-03-31T04:00:00Z" });
    open(
      { ...club, upcoming: [sale] },
      [toSession(sale)].map((s) => ({ ...s, day: "2026-12-23" })),
    );
    await button(/^Go to Merch/);
    expect(rows("Coming up")[0]).toHaveTextContent(
      "NowMerchFri, Sep 4, 2026 - Tue, Mar 30, 2027, DH 1211",
    );
    expect(screen.getByTestId("day")).toHaveTextContent("2026-12-23");
  });

  it("shows what a quiet club did lately", async () => {
    open({ ...club, past: [series("Crane night", "2026-12-02T22:00:00Z")] });
    expect(await screen.findByText("Nothing scheduled")).toBeInTheDocument();
    expect(rows("Lately").map((row) => row.textContent)).toEqual(["Dec 2Crane night"]);
  });
});

describe("the address", () => {
  it("sends a course to its own page", async () => {
    open({ ...club, type: "COURSE", name: "15-122 Principles of Imperative Computation" });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/courses/15-122"));
  });

  it("is not found for an unknown id", async () => {
    open(new Error("404 NOT FOUND"));
    await waitFor(() => expect(notFound).toHaveBeenCalled());
  });

  it("is not found for an id that is not a number, without asking the API", async () => {
    const layout = (id: string) => OrgLayout({ children: "page", params: Promise.resolve({ id }) });
    expect(await layout("4")).toBe("page");
    expect(notFound).not.toHaveBeenCalled();
    await layout("abc");
    expect(notFound).toHaveBeenCalled();
  });

  it("offers another try when the club does not load", async () => {
    open(new Error("500"));
    const retry = await button("Try again");
    vi.mocked(api.get).mockResolvedValue({ data: club });
    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Origami Club" })).toBeInTheDocument();
  });
});
