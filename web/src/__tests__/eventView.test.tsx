import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../app/utils/api/api";
import OpenPanel from "../app/components/frame/OpenPanel";
import EventView from "../app/components/event/EventView";
import { fetchSessions, saveGoing } from "../app/utils/api/calendar";
import { fetchEventPage, fetchGuests } from "../app/utils/api/events";
import { getOrgSummary } from "../app/utils/api/organizations";
import type { Session } from "../app/utils/session";
import type { EventPage, OrgSummary } from "../app/utils/types";
import { useAuth } from "../context/AuthContext";
import { useCalendar } from "../context/CalendarContext";
import Providers from "../app/components/frame/Providers";

// Formats of times are made once, when their file is loaded.
vi.hoisted(() => (process.env.TZ = "America/New_York"));
vi.mock("../app/utils/api/calendar");
vi.mock("../app/utils/api/events");
vi.mock("../app/utils/api/organizations", async (original) => ({
  ...(await original<object>()),
  getOrgSummary: vi.fn(),
}));

const at = (day: number, hour: number) => new Date(2027, 1, day, 0, hour * 60).toISOString();
const date = (day: number, event_id = 5) => ({
  event_id,
  day: `2027-02-${String(day).padStart(2, "0")}`,
  start: at(day, 13),
  end: at(day, 15),
  location: "CUC 100",
  moved_from: null,
});

const page: EventPage = {
  id: 5,
  title: "Board Games",
  description: "Bring a friend. Rules at https://games.test/rules.",
  host: { id: 9, name: "Board Game Club", kind: "club", course_number: null },
  source_url: null,
  is_linked: false,
  all_day: false,
  timezone: "America/New_York",
  repeats: "weekly",
  date: date(6),
  next_dates: [date(6), date(13), date(20)],
  guest_list: false,
  poster: null,
  picture: null,
  going: 21,
  first_time: 9,
  you: { going: false, every: false },
  can_edit: false,
};

const games: Session = {
  ...date(6),
  title: "Board Games",
  all_day: false,
  timezone: "America/New_York",
  host_id: 9,
  host: "Board Game Club",
  kind: "event",
  repeats: "weekly",
  going: false,
  every: false,
};
const lecture: Session = {
  ...games,
  event_id: 1,
  title: "15122 Lec 1",
  section: "Lec 1",
  start: at(6, 14),
  end: at(6, 16),
  host_id: 1,
  host: "15-122 Principles of Imperative Computation",
  kind: "class",
  going: true,
  every: true,
};
const club = {
  org_id: 9,
  name: "Board Game Club",
  type: "CLUB",
  description: "We play games. All are welcome! We meet on Saturdays.",
  logo: null,
  upcoming: [
    {
      event_id: 8,
      day: "2027-02-05",
      title: "Chess",
      start_datetime: at(5, 18),
      end_datetime: at(5, 20),
      is_all_day: false,
      event_timezone: "America/New_York",
      location: "",
      source_url: null,
      repeats: null,
      more_dates: 0,
      usual_days: [],
    },
  ],
  past: [],
} as unknown as OrgSummary;

const has = (...sessions: Session[]) => vi.mocked(fetchSessions).mockResolvedValue(sessions);
const isAbout = (changes: Partial<EventPage>) =>
  vi.mocked(fetchEventPage).mockResolvedValue({ ...page, ...changes });

async function openPanel(param = "event-5.2027-02-06") {
  window.history.replaceState(null, "", `/?open=${param}`);
  render(
    <Providers>
      <OpenPanel />
    </Providers>,
  );
  await screen.findAllByRole("heading", { level: 2 });
}

async function openPage(day?: string) {
  render(
    <Providers>
      <EventView id={5} day={day} size="page" />
    </Providers>,
  );
  await screen.findByRole("heading", { level: 1 });
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const section = (name: string) => within(screen.getByText(name).closest("section")!);
const saved = () => vi.mocked(saveGoing).mock.calls.map(([, changes]) => changes);

beforeEach(() => {
  vi.clearAllMocks();
  window.innerWidth = 1440;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 1, 2, 10) });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  Object.assign(useAuth(), { isSignedIn: true });
  has(games);
  isAbout({});
  vi.mocked(getOrgSummary).mockResolvedValue(club);
  vi.mocked(saveGoing).mockResolvedValue({} as never);
});

describe("an event", () => {
  it("says when, where, who goes and what it is about", async () => {
    await openPanel();
    expect(screen.getByRole("heading", { name: "Board Games" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Board Game Club" })).toHaveAttribute(
      "href",
      "/clubs/9",
    );
    expect(screen.getByText("Saturday, February 6")).toBeInTheDocument();
    expect(screen.getByText("1 - 3 PM, every week")).toBeInTheDocument();
    expect(await screen.findByText("You're free")).toBeInTheDocument();
    expect(screen.getByText("21 going").parentElement).toHaveTextContent(
      "21 going, 9 first-timers",
    );
    // The full stop after it is not part of the address.
    expect(screen.getByRole("link", { name: "games.test/rules" })).toHaveAttribute(
      "href",
      "https://games.test/rules",
    );
    expect(screen.getByRole("link", { name: "View event page" })).toHaveAttribute(
      "href",
      "/events/5?day=2027-02-06",
    );
  });

  it("says what it overlaps", async () => {
    has(games, lecture);
    await openPanel();
    expect(await screen.findByText("Overlaps 15-122 Lec 1")).toBeInTheDocument();
  });

  it.each([
    [at(6, 16), at(6, 17), "You're free until 15-122 Lec 1 at 4 PM"],
    [at(6, 11), at(6, 12), "You're free after 15-122 Lec 1 at 12 PM"],
  ])("says what comes right before or after", async (start, end, text) => {
    has(games, { ...lecture, start, end });
    await openPanel();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("leaves out a count that the API does not give", async () => {
    isAbout({ going: null, first_time: null });
    await openPanel();
    await screen.findByText("About");
    expect(screen.queryByText(/going/)).not.toBeInTheDocument();
  });

  it("is gone to once, or every week, and I am counted at once", async () => {
    await openPanel();
    await screen.findByText("21 going");
    click("Go");
    expect(button("Going")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("22 going")).toBeInTheDocument();
    click("Go every week");
    await waitFor(() =>
      expect(saved()).toEqual([
        [{ event_id: 5, day: "2027-02-06", going: true }],
        [{ event_id: 5, going: true }],
      ]),
    );
  });

  it("has its other dates, and what else its club holds", async () => {
    await openPanel();
    const dates = section("More dates").getAllByRole("link");
    expect(dates.map((link) => link.textContent)).toEqual(["Sat, Feb 13", "Sat, Feb 20"]);
    await screen.findByText("More from Board Game Club");
    expect(section("More from Board Game Club").getByText("Chess")).toBeInTheDocument();
  });

  it("cannot be gone to once it is over", async () => {
    vi.setSystemTime(new Date(2027, 1, 7));
    await openPanel();
    await screen.findByText("About");
    expect(screen.queryByRole("button", { name: "Go" })).not.toBeInTheDocument();
  });

  it("says that it moved, or that it is gone", async () => {
    vi.mocked(fetchEventPage).mockImplementation((_, day) =>
      day ? Promise.reject(new ApiError(404)) : Promise.resolve(page),
    );
    has();
    await openPanel("event-5.2027-02-03");
    expect(
      screen.getByText("This event is no longer on Wednesday, February 3"),
    ).toBeInTheDocument();
    expect(screen.getByText("Saturday, February 6")).toBeInTheDocument();
  });

  it("says that it is gone", async () => {
    vi.mocked(fetchEventPage).mockRejectedValue(new ApiError(404));
    has();
    window.history.replaceState(null, "", "/?open=event-5");
    render(
      <Providers>
        <OpenPanel />
      </Providers>,
    );
    expect(await screen.findByText(/no longer exists/)).toBeInTheDocument();
  });

  it("that is a class is on the page of its course", async () => {
    vi.mocked(fetchEventPage).mockResolvedValue({ class_of: "15-122" });
    render(
      <Providers>
        <EventView id={5} size="page" />
      </Providers>,
    );
    await waitFor(() => expect(useRouter().replace).toHaveBeenCalledWith("/courses/15-122"));
  });
});

describe("a guest list", () => {
  const listed = { ...games, guest_list: true };

  it("says who will see my name before I sign up", async () => {
    has(listed);
    isAbout({ guest_list: true });
    await openPanel();
    expect(screen.getByText(/^Board Game Club will see your name and email/)).toBeInTheDocument();
    has({ ...listed, going: true });
    click("Sign up");
    await waitFor(() =>
      expect(saved()).toEqual([
        [{ event_id: 5, day: "2027-02-06", going: true, guest_list: true }],
      ]),
    );
    expect(screen.queryByText(/will see your name/)).not.toBeInTheDocument();
  });

  it("is never joined from a list: the event opens instead", async () => {
    function List() {
      const { go } = useCalendar();
      return <button onClick={() => void go({ session: listed, going: true })}>Row</button>;
    }
    render(
      <Providers>
        <List />
      </Providers>,
    );
    await act(async () => click("Row"));
    expect(window.location.search).toBe("?open=event-5.2027-02-06");
    expect(saveGoing).not.toHaveBeenCalled();
  });

  it("is shown to the people who run the club, to copy or download", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    isAbout({ guest_list: true, can_edit: true, first_time: 1 });
    vi.mocked(fetchGuests).mockResolvedValue({
      day: "2027-02-06",
      guests: [
        { name: "Priya", email: "priya@andrew.cmu.edu" },
        { name: "Wen", email: "wen@andrew.cmu.edu" },
      ],
    });
    await openPanel();
    expect(await screen.findByText("2 signed up, 1 first-timer")).toBeInTheDocument();
    expect(
      screen.getByText("Only people who manage Board Game Club can see this list."),
    ).toBeVisible();
    click("Copy");
    expect(writeText).toHaveBeenCalledWith("Priya\tpriya@andrew.cmu.edu\nWen\twen@andrew.cmu.edu");
    vi.unstubAllGlobals();
  });

  it("is not shown to a site admin, who may not see it", async () => {
    isAbout({ guest_list: true, can_edit: true });
    vi.mocked(fetchGuests).mockRejectedValue(new ApiError(403));
    await openPanel();
    await screen.findByText("About");
    await waitFor(() => expect(fetchGuests).toHaveBeenCalled());
    expect(screen.queryByText("Guest list")).not.toBeInTheDocument();
  });
});

describe("the page of an event", () => {
  it("has the day as its title, and what its club is", async () => {
    await openPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      /^Board Games, ?Saturday, February 6, ?1 - 3 PM$/,
    );
    expect(screen.getByRole("link", { name: "Calendar" })).toHaveAttribute(
      "href",
      "/?open=event-5.2027-02-06",
    );
    expect(await screen.findByText("We play games. All are welcome!")).toBeInTheDocument();
  });

  it("says that it is canceled, to whoever has an old link", async () => {
    vi.mocked(fetchEventPage).mockResolvedValue({
      canceled: "Game Night",
      host: "Board Game Club",
      day: "2027-02-04",
    });
    await openPage();
    expect(
      await screen.findByText("Canceled. It would have been on Thursday, February 4."),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Game Night" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /go/i })).not.toBeInTheDocument();
  });

  it("can be read signed out, and going leads to signing in", async () => {
    Object.assign(useAuth(), { isSignedIn: false });
    isAbout({ you: null });
    await openPage();
    expect(screen.queryByRole("link", { name: "Calendar" })).not.toBeInTheDocument();
    expect(screen.queryByText(/You are free/)).not.toBeInTheDocument();
    click("Sign in to go");
    expect(useAuth().signIn).toHaveBeenCalled();
    expect(saveGoing).not.toHaveBeenCalled();
  });

  it("copies a link to this date, and on a phone opens the share sheet", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText }, share });
    await openPage();
    click("Copy link");
    const url = `${window.location.origin}/events/5?day=2027-02-06`;
    expect(writeText).toHaveBeenCalledWith(url);
    act(() => {
      window.innerWidth = 390;
      window.dispatchEvent(new Event("resize"));
    });
    fireEvent.click(await screen.findByRole("button", { name: "Share" }));
    expect(share).toHaveBeenCalledWith({ title: "Board Games", url });
    vi.unstubAllGlobals();
  });

  it("of my own event is for sharing and editing, not for going", async () => {
    has();
    isAbout({
      host: { id: 40, name: "Test User", kind: "person", course_number: null },
      can_edit: true,
      going: 0,
    });
    await openPage();
    expect(screen.getByText("Hosted by you")).toBeInTheDocument();
    expect(button("Edit")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go" })).not.toBeInTheDocument();
  });

  it("of an event by someone else leads to what else they host", async () => {
    has();
    isAbout({ host: { id: 40, name: "Priya N.", kind: "person", course_number: null } });
    await openPage();
    expect(screen.getByRole("link", { name: /Priya N\./ })).toHaveAttribute("href", "/clubs/40");
    expect(button("Go")).toBeInTheDocument();
  });
});
