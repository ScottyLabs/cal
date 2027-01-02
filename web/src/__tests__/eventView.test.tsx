import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { changed, forgetAll } from "../app/data/store";
import { ApiError } from "../app/utils/api/api";
import OpenPanel from "../app/components/frame/OpenPanel";
import Door from "../app/components/event/Door";
import EventView from "../app/components/event/EventView";
import { EventRow } from "../app/events/Row";
import { fetchSessions, saveAnswers, saveGoing } from "../app/utils/api/calendar";
import {
  acceptHosting,
  deleteEvent,
  fetchEvent,
  fetchEventPage,
  fetchGuests,
  fetchDoor,
  messageGuests,
  letIn,
  removeGuest,
  saveHere,
  scanDoor,
} from "../app/utils/api/events";
import { fetchWalks } from "../app/utils/api/places";
import { getOrgSummary } from "../app/utils/api/organizations";
import type { Session } from "../app/utils/session";
import type { EventType } from "../app/types/EventType";
import type { RecurrenceRule } from "../app/utils/recurrence";
import type { EventPage, OrgSummary } from "../app/utils/types";
import { useAuth } from "../context/AuthContext";
import { useCalendar } from "../context/CalendarContext";
import { getSchedule } from "../app/utils/api/schedules";
import { canceledOf, WITH_CLASSES } from "./hosts";
import Providers from "../app/components/frame/Providers";

// Formats of times are made once, when their file is loaded.
vi.hoisted(() => (process.env.TZ = "America/New_York"));
vi.mock("../app/utils/api/calendar");
vi.mock("../app/utils/api/events");
vi.mock("../app/utils/api/schedules", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../app/utils/api/schedules")>()),
  getSchedule: vi.fn(),
}));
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
  host: { id: 9, name: "Board Game Club", logo: null, kind: "club", course_number: null },
  cohost: null,
  managed_by: [],
  asked: null,
  source_url: null,
  also_at: null,
  has_meeting: false,
  meeting_url: null,
  is_linked: false,
  all_day: false,
  timezone: "America/New_York",
  repeats: "weekly",
  date: date(6),
  next_dates: [date(6), date(13), date(20)],
  past_dates: [],
  guest_list: false,
  spots: null,
  taken: null,
  waiting: 0,
  signup_closes: null,
  signup_url: null,
  is_listed: true,
  poster: null,
  picture: null,
  going: 21,
  first_time: 9,
  you: { going: false, every: false, waiting: null, hosting: false },
  can_edit: false,
  is_cohost: false,
  messages: [],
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
      next_dates: [],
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
/** Opens the menu at the end of the row, and chooses this. */
const more = async (name: string) => {
  click("More options");
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};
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
  // Fetched once for all tests.
  vi.mocked(fetchWalks).mockResolvedValue({ WEH: { DH: 300 }, TEP: { DH: 930 } });
  vi.mocked(saveGoing).mockResolvedValue({} as never);
  vi.mocked(getSchedule).mockResolvedValue(WITH_CLASSES);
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
      "21 going, 9 for the first time",
    );
    // The full stop after it is not part of the address.
    expect(screen.getByRole("link", { name: "games.test/rules" })).toHaveAttribute(
      "href",
      "https://games.test/rules",
    );
    click("More options");
    expect(await screen.findByRole("menuitem", { name: "View event page" })).toHaveAttribute(
      "href",
      "/events/5?day=2027-02-06",
    );
  });

  it.each([
    ["it is on", lecture.start, lecture.end],
    ["it began the evening before", at(5, 20), at(6, 15)],
  ])("says what it overlaps when %s", async (_, start, end) => {
    has(games, { ...lecture, start, end });
    await openPanel();
    expect(await screen.findByText("Overlaps 15-122 Lec 1")).toBeInTheDocument();
  });

  it("does not call someone free of whom it knows no classes", async () => {
    vi.mocked(getSchedule).mockResolvedValue({ schedule_id: 1, courses: [], clubs: [] });
    await openPanel();
    expect(await screen.findByText("More from Board Game Club")).toBeInTheDocument();
    expect(screen.queryByText(/You're free/)).not.toBeInTheDocument();
  });

  it.each([
    [at(6, 16), at(6, 17), "You're free until 15-122 Lec 1 at 4 PM"],
    [at(6, 11), at(6, 12), "You're free. 15-122 Lec 1 ends at 12 PM."],
  ])("says what comes right before or after", async (start, end, text) => {
    // Those of Google come after all others, also when they are earlier.
    const later = { ...lecture, event_id: 2, start: at(6, 17), end: at(6, 18), section: "Lec 9" };
    has(games, later, { ...lecture, start, end });
    await openPanel();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("says who can come and the topics, also without a description", async () => {
    isAbout({ description: null, audience: "Open to everyone.", topics: ["Music", "Art"] });
    await openPanel();
    expect(await screen.findByText(/Open to everyone\.\s+Music, Art/)).toBeInTheDocument();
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
    await screen.findByText("More dates");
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

  it("says when it is not on that day", async () => {
    vi.mocked(fetchEventPage).mockImplementation((_, day) =>
      day ? Promise.reject(new ApiError(404)) : Promise.resolve(page),
    );
    has();
    await openPanel("event-5.2027-02-03");
    expect(screen.getByText("This event isn't on Wednesday, February 3.")).toBeInTheDocument();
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
    expect(await screen.findByText("Event not found")).toBeInTheDocument();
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

it("that moved says from when, and what the host said about it", async () => {
  const moved = { moved_from: at(6, 12), moved_message: "The kitchen opens later." };
  has({ ...games, moved_from: moved.moved_from });
  isAbout({ date: { ...date(6), ...moved } });
  await openPanel();
  expect(screen.getByText("Moved from 12 PM")).toBeInTheDocument();
  expect(await screen.findByText('"The kitchen opens later."')).toBeInTheDocument();
});

it("that goes on as another event is that one, also from an old link", async () => {
  has({ ...games, event_id: 8, going: true });
  isAbout({ id: 8, date: date(6, 8), next_dates: [date(6, 8)] });
  await openPanel();
  // With the answer that the calendar has, about the event it is now.
  await screen.findByText("22 going");
  expect(await screen.findByRole("button", { name: "Going" })).toBeInTheDocument();
  click("Going");
  await waitFor(() =>
    expect(saved()).toEqual([[{ event_id: 8, day: "2027-02-06", going: false }]]),
  );
});

describe("where it is", () => {
  const dumplings = { ...games, location: "DH 1212" };
  const before = (more: Partial<Session> = {}): Session => ({
    ...lecture,
    start: at(6, 11),
    end: at(6, 12 + 50 / 60),
    location: "WEH 5421",
    ...more,
  });
  const drawing = () => document.querySelector<SVGPathElement>('[data-building="DH"]');
  const walk = () => screen.queryByText(/min walk/)?.parentElement;
  const settled = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

  it("says the building and floor, with the building in the color of its host", async () => {
    has(dumplings);
    await openPanel();
    expect(await screen.findByRole("link", { name: "DH 1212" })).toHaveAttribute(
      "href",
      "https://cmumaps.com/DH-1212",
    );
    expect(screen.getByText("Doherty Hall, floor 1")).toBeInTheDocument();
    expect(drawing()!.style.fill).not.toBe("");
    expect(drawing()!.closest("a")).toHaveAttribute("href", "https://cmumaps.com/DH-1212");
    expect(screen.getAllByRole("link", { name: "Directions to DH 1212" })).toHaveLength(1);
    await settled();
    expect(walk()).toBeUndefined();
  });

  it.each(["Zoom", "The Cut", "Mellon Institute"])("has no drawing for %s", async (location) => {
    has({ ...games, location }, before());
    await openPanel();
    await settled();
    expect(drawing()).toBeNull();
    expect(walk()).toBeUndefined();
  });

  it("says the walk from what comes before it", async () => {
    has(dumplings, before());
    await openPanel();
    await screen.findByText("4 min walk");
    expect(walk()).toHaveTextContent(/^4 min walk from 15-122 in WEH$/);
    expect(walk()).not.toHaveClass("text-now");
  });

  it("says in red when there is not enough time for it", async () => {
    has(dumplings, before({ kind: "event", title: "Chess", location: "TEP 1403" }));
    await openPanel();
    await screen.findByText("12 min walk");
    expect(walk()).toHaveTextContent(/^12 min walk from Chess in TEP, 10 min break$/);
    expect(walk()).toHaveClass("text-now");
  });

  it.each<[string, Partial<Session>]>([
    ["what I do not go to", { going: false }],
    ["the same building", { location: "DH 2210" }],
    ["a place that is not known", { location: "TBD" }],
    ["a building without a known distance", { location: "GHC 4401" }],
    ["more than two hours before", { start: at(6, 9), end: at(6, 10.9) }],
    ["something that is still on", { end: at(6, 13.5) }],
    ["office hours", { kind: "help", course_id: 1 }],
  ])("says no walk from %s", async (_, more) => {
    has(dumplings, before(more));
    await openPanel();
    await settled();
    expect(drawing()).toBeInTheDocument();
    expect(walk()).toBeUndefined();
  });
});

describe("a sign-up", () => {
  const listed = { ...games, guest_list: true, repeats: null };
  const out = { going: false, every: false, waiting: null, hosting: false };
  /** An event with 40 spots, as the API has it for someone who has not signed up. */
  const isFor40 = (taken: number, waiting = 0, changes: Partial<EventPage> = {}) =>
    isAbout({ guest_list: true, repeats: null, spots: 40, taken, waiting, ...changes });

  it("says who will see my name before I sign up", async () => {
    has(listed);
    isAbout({ guest_list: true });
    await openPanel();
    expect(screen.getByText(/^The hosts will see your name and email/)).toBeInTheDocument();
    has({ ...listed, going: true });
    click("Sign up");
    await waitFor(() =>
      expect(saved()).toEqual([
        [{ event_id: 5, day: "2027-02-06", going: true, guest_list: true }],
      ]),
    );
    expect(button("Signed up")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(/will see your name/)).not.toBeInTheDocument();
  });

  it("is never made from a list: the event opens instead", async () => {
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

  it.each([
    [7, 0, "40 spots", "Sign up"],
    [8, 0, "8 of 40 spots taken", "Sign up"],
    [23, 0, "23 of 40 spots taken", "Sign up"],
    [40, 0, "Full", "Join waitlist"],
    [40, 6, "Full, 6 on the waitlist", "Join waitlist"],
  ])("with %i of 40 taken and %i waiting says so", async (taken, waiting, text, label) => {
    has(listed);
    isFor40(taken, waiting);
    await openPanel();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(button(label)).toBeEnabled();
  });

  it("says nothing of spots before it knows them", async () => {
    has(listed);
    vi.mocked(fetchEventPage).mockReturnValue(new Promise(() => undefined));
    await openPanel();
    // It can be full, or closed.
    expect(screen.queryByRole("button", { name: /Sign up|waitlist/ })).not.toBeInTheDocument();
  });

  it("takes a spot at once, and gives it back", async () => {
    has(listed);
    isFor40(23);
    await openPanel();
    await screen.findByText("23 of 40 spots taken");
    vi.mocked(saveGoing).mockReturnValue(new Promise(() => undefined));
    click("Sign up");
    expect(button("Signed up")).toBeInTheDocument();
    expect(screen.getByText("24 of 40 spots taken")).toBeInTheDocument();
    click("Signed up");
    expect(button("Sign up")).toBeInTheDocument();
    expect(screen.getByText("23 of 40 spots taken")).toBeInTheDocument();
  });

  it("puts me on the waitlist at once when it is full", async () => {
    has(listed);
    isFor40(40, 2);
    await openPanel();
    await screen.findByText("Full, 2 on the waitlist");
    vi.mocked(saveGoing).mockReturnValue(new Promise(() => undefined));
    click("Join waitlist");
    expect(button("On the waitlist, 3rd in line")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Full, 3 on the waitlist")).toBeInTheDocument();
    expect(screen.queryByText(/will see your name/)).not.toBeInTheDocument();
    // They knew.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await waitFor(() => expect(saveGoing).toHaveBeenCalled());
    expect(saved()).toEqual([[{ event_id: 5, day: "2027-02-06", going: true, guest_list: true }]]);
  });

  it("says so when the last spot went to someone else", async () => {
    has(listed);
    isFor40(39);
    await openPanel();
    await screen.findByText("39 of 40 spots taken");
    has({ ...listed, going: false, every: true, waiting: true });
    isFor40(40, 1, { you: { ...out, every: true, waiting: 1 } });
    click("Sign up");
    expect(button("Signed up")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Someone else got the last spot, so you're on the waitlist.",
    );
    expect(button("On the waitlist, 1st in line")).toBeInTheDocument();
    expect(await screen.findByText("Full, 1 on the waitlist")).toBeInTheDocument();
  });

  it("puts everything back when it could not be saved", async () => {
    has({ ...listed, waiting: true, every: true });
    isFor40(40, 2, { you: { ...out, every: true, waiting: 2 } });
    await openPanel();
    await screen.findByText("Full, 2 on the waitlist");
    vi.mocked(saveGoing).mockRejectedValue(new ApiError(500));
    click("On the waitlist, 2nd in line");
    // It asks first, because the place in line would be gone.
    expect(saveGoing).not.toHaveBeenCalled();
    expect(screen.getByText("If you join again, you'll be last in line.")).toBeVisible();
    click("Leave waitlist");
    expect(await screen.findByRole("button", { name: "Join waitlist" })).toBeInTheDocument();
    expect(await screen.findByText("Couldn't save your change")).toBeInTheDocument();
    expect(button("On the waitlist, 2nd in line")).toBeInTheDocument();
  });

  it("says until when, and after that when it closed", async () => {
    has(listed);
    isFor40(23, 0, { signup_closes: at(5, 17) });
    await openPanel();
    expect(await screen.findByText("Sign up by Fri, Feb 5, 5 PM")).toBeInTheDocument();
    cleanup();
    forgetAll();

    vi.setSystemTime(new Date(2027, 1, 5, 18));
    await openPanel();
    expect(await screen.findByText("Sign-ups closed Feb 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sign up/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/will see your name/)).not.toBeInTheDocument();
  });

  it("can be taken back after it closed", async () => {
    has({ ...listed, going: true });
    isFor40(23, 0, { signup_closes: at(1, 17), you: { ...out, going: true } });
    await openPanel();
    await screen.findByText("23 of 40 spots taken");
    expect(button("Signed up")).toBeEnabled();
    expect(screen.queryByText(/closed/)).not.toBeInTheDocument();
  });

  it("that closed a moment ago says why it failed", async () => {
    has(listed);
    isFor40(23);
    await openPanel();
    await screen.findByText("23 of 40 spots taken");
    const error = "Sign-ups for this event are closed";
    vi.mocked(saveGoing).mockRejectedValue(new ApiError(409, { error }));
    click("Sign up");
    expect(await screen.findByText(error)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(button("Sign up")).toBeInTheDocument();
  });

  it("with spots is for one date at a time, and every date can still be left", async () => {
    has({ ...listed, repeats: "weekly" });
    isFor40(23, 0, { repeats: "weekly" });
    await openPanel();
    await screen.findByText("23 of 40 spots taken");
    expect(screen.queryByRole("button", { name: /every week/ })).not.toBeInTheDocument();
    cleanup();
    forgetAll();

    // They went every week before there were spots.
    has({ ...listed, repeats: "weekly", going: true, every: true });
    isFor40(23, 0, {
      repeats: "weekly",
      you: { going: true, every: true, waiting: null, hosting: false },
    });
    await openPanel();
    await screen.findByText("23 of 40 spots taken");
    click("Every week");
    await waitFor(() => expect(saved()).toEqual([[expect.objectContaining({ going: false })]]));
    expect(saved()[0]![0]).not.toHaveProperty("day");
  });

  describe("with questions", () => {
    const questions = [
      { id: "f", text: "Food?", choices: ["Vegan", "None"], required: true },
      { id: "n", text: "Note?", choices: null, required: false },
    ];
    const dialog = () => within(screen.getByRole("dialog", { name: /^Sign up for|answers$/ }));
    const press = (name: string) => fireEvent.click(dialog().getByRole("button", { name }));

    it("asks them before I sign up, and again when I want to change something", async () => {
      has(listed);
      isAbout({ guest_list: true, repeats: null, questions, you: out });
      await openPanel();
      click("Sign up");
      expect(saveGoing).not.toHaveBeenCalled();
      expect(dialog().getByText(/^The hosts will see your name, email and/)).toBeInTheDocument();
      expect(dialog().getByRole("button", { name: "Sign up" })).toBeDisabled();
      press("Vegan");
      has({ ...listed, going: true });
      await act(async () => press("Sign up"));
      expect(saved()).toEqual([
        [
          {
            event_id: 5,
            day: "2027-02-06",
            going: true,
            guest_list: true,
            answers: { f: "Vegan" },
          },
        ],
      ]);

      click("Edit answers");
      expect(dialog().getByRole("button", { name: "Vegan" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      fireEvent.change(dialog().getByLabelText("Note? (optional)"), { target: { value: " Hi " } });
      await act(async () => press("Save"));
      expect(vi.mocked(saveAnswers).mock.calls[0]![1]).toEqual({ f: "Vegan", n: "Hi" });
      expect(saveGoing).toHaveBeenCalledTimes(1);
    });

    it("takes back that I gave up my spot, and says when someone else has it by then", async () => {
      const signedUp = { ...listed, going: true };
      has(signedUp);
      isFor40(39, 0, { you: { ...out, going: true, answers: { f: "Vegan" } }, questions });
      await openPanel();
      click("Signed up");
      expect(button("Sign up")).toBeInTheDocument();
      has({ ...listed, waiting: true });
      isFor40(40, 1, { you: { ...out, waiting: 1 }, questions });
      click("Undo");
      expect(await screen.findByRole("alert")).toHaveTextContent("Someone else got the last spot");
      expect(saved().at(-1)).toEqual([
        {
          event_id: 5,
          day: "2027-02-06",
          going: true,
          guest_list: true,
          answers: { f: "Vegan" },
        },
      ]);
    });

    it("has the new questions when the host changed them meanwhile", async () => {
      has({ ...listed, going: true });
      const you = { ...out, going: true, answers: { f: "Vegan" } };
      isAbout({ guest_list: true, repeats: null, questions, you });
      vi.mocked(saveAnswers).mockRejectedValueOnce(new ApiError(409));
      await openPanel();
      click("Edit answers");
      const size = { id: "s", text: "Size?", choices: ["M", "L"], required: true };
      isAbout({ guest_list: true, repeats: null, questions: [size], you });
      await act(async () => press("Save"));
      press("M");
      await act(async () => press("Save"));
      expect(vi.mocked(saveAnswers).mock.lastCall![1]).toEqual({ s: "M" });
    });

    it("keeps an answer that is no longer a choice", async () => {
      has({ ...listed, going: true });
      const you = { ...out, going: true, answers: { f: "Meat" } };
      isAbout({ guest_list: true, repeats: null, questions, you });
      await openPanel();
      click("Edit answers");
      expect(dialog().getByRole("button", { name: "Meat" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    it("asks again when I gave several answers and the host wants one now", async () => {
      has({ ...listed, going: true });
      const you = { ...out, going: true, answers: { f: ["Vegan", "None"] } };
      isAbout({ guest_list: true, repeats: null, questions, you });
      await openPanel();
      click("Edit answers");
      expect(dialog().getByRole("button", { name: "Save" })).toBeDisabled();
      press("None");
      await act(async () => press("Save"));
      expect(vi.mocked(saveAnswers).mock.lastCall![1]).toEqual({ f: "None" });
    });

    it("does not ask again for one date of a series that I go to", async () => {
      has({ ...games, guest_list: true, every: true });
      const you = { ...out, every: true, answers: { f: "None" } };
      isAbout({ guest_list: true, questions, you });
      await openPanel();
      click("Sign up");
      await waitFor(() => expect(saveGoing).toHaveBeenCalled());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("on another site leads there, and can still be put on my calendar", async () => {
    isAbout({ repeats: null, signup_url: "https://www.forms.gle/abc?x=1" });
    has({ ...games, repeats: null });
    await openPanel();
    const link = await screen.findByRole("link", { name: "Sign up on forms.gle" });
    expect(link).toHaveAttribute("href", "https://www.forms.gle/abc?x=1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // Nobody here sees a name.
    expect(screen.queryByText(/will see your name/)).not.toBeInTheDocument();
    click("Go");
    expect(button("Going")).toHaveAttribute("aria-pressed", "true");
    await waitFor(() =>
      expect(saved()).toEqual([[{ event_id: 5, day: "2027-02-06", going: true }]]),
    );
  });

  it("asks someone who is signed out to sign in first", async () => {
    Object.assign(useAuth(), { isSignedIn: false });
    isFor40(40, 3, { you: null });
    await openPage();
    click("Sign in to join the waitlist");
    expect(useAuth().signIn).toHaveBeenCalled();
    expect(saveGoing).not.toHaveBeenCalled();
  });

  it("for an event that is not listed is there at once too", async () => {
    // The calendar only has it once they go.
    has();
    isFor40(23, 0, { is_listed: false });
    await openPanel();
    await screen.findByText("23 of 40 spots taken");
    expect(screen.queryByText(/people with the link/)).not.toBeInTheDocument();
    vi.mocked(saveGoing).mockReturnValue(new Promise(() => undefined));
    click("Sign up");
    expect(button("Signed up")).toBeInTheDocument();
    expect(screen.getByText("24 of 40 spots taken")).toBeInTheDocument();
  });

  it("that is on the waitlist says so in the lists, and is not filled", async () => {
    vi.setSystemTime(new Date(2027, 1, 6, 9));
    has({ ...listed, waiting: true });
    render(
      <Providers>
        <OpenPanel />
        <ul>
          <EventRow session={{ ...listed, waiting: true }} />
          <EventRow session={{ ...listed, going: true }} />
        </ul>
      </Providers>,
    );
    const day = within(await screen.findByRole("region", { name: "Day" }));
    const link = await day.findByRole("link", { name: /^On the waitlist for Board Games/ });
    expect(link).toHaveTextContent("On the waitlist");
    expect(link.closest("li")!.querySelector(".host-tint")).toBeNull();
    expect(day.queryByRole("button", { name: /Board Games/ })).not.toBeInTheDocument();
    expect(screen.getByText("On the waitlist", { selector: "b" })).toBeInTheDocument();
    expect(screen.getByText("Going", { selector: "b" })).toBeInTheDocument();
  });
});

describe("a guest list", () => {
  const guests = (count: number, waiting = 0) =>
    Array.from({ length: count + waiting }, (_, i) => ({
      id: i + 1,
      name: `Guest ${i + 1}`,
      email: `guest${i + 1}@andrew.cmu.edu`,
      waiting: i >= count,
      answers: [],
      here: null,
    }));
  const isHosted = (count: number, waiting = 0, changes: Partial<EventPage> = {}) => {
    isAbout({
      guest_list: true,
      can_edit: true,
      spots: 40,
      taken: count,
      waiting,
      first_time: 11,
      you: { ...page.you!, hosting: true },
      ...changes,
    });
    vi.mocked(fetchGuests).mockResolvedValue({
      day: "2027-02-06",
      has_email: true,
      questions: [],
      guests: guests(count, waiting),
    });
  };
  const list = async () => within(await screen.findByRole("region", { name: "Guest list" }));
  const marks = (name: string) => document.querySelectorAll(`[data-mark="${name}"]`);
  const names = (of: Awaited<ReturnType<typeof list>>) =>
    of.getAllByRole("listitem").map((item) => item.querySelector("span")!.textContent);

  it("counts who comes, with a mark for each spot and for everyone who waits", async () => {
    isHosted(40, 6);
    await openPanel();
    const shown = await list();
    expect(shown.getByText("40").parentElement).toHaveTextContent(
      "40of 40 signed up, 6 on the waitlist, 11 for the first time",
    );
    expect([marks("taken"), marks("free"), marks("waiting")].map((m) => m.length)).toEqual([
      40, 0, 6,
    ]);
    // It is said once.
    expect(screen.queryByText(/^Full/)).not.toBeInTheDocument();
  });

  it("leaves room for the spots that are free", async () => {
    isHosted(23, 0, { first_time: 0 });
    await openPanel();
    const shown = await list();
    expect(shown.getByText("23").parentElement).toHaveTextContent(/^23of 40 signed up$/);
    expect([marks("taken").length, marks("free").length]).toEqual([23, 17]);
    expect(shown.queryByText(/waitlist|first time/)).not.toBeInTheDocument();
  });

  it("has only the numbers once an event is over for a year", async () => {
    isHosted(23, 0, { first_time: 0 });
    vi.mocked(fetchGuests).mockResolvedValue({
      day: "2027-02-06",
      has_email: false,
      questions: [],
      guests: null,
      counts: { signed_up: 23, waiting: 4, here: 0, of: 23 },
    });
    await openPanel();
    const shown = await list();
    expect(shown.getByText("23").parentElement).toHaveTextContent(
      "23of 40 signed up, 4 on the waitlist",
    );
    expect(shown.getByText("Names are shown for a year after an event.")).toBeInTheDocument();
    expect(shown.queryByRole("button")).not.toBeInTheDocument();
  });

  it("has the names in order, with those who wait apart", async () => {
    isHosted(40, 2);
    await openPanel();
    const shown = await list();
    const first = Array.from({ length: 4 }, (_, i) => `Guest ${i + 1}`);
    expect(names(shown)).toEqual([...first, "Guest 41", "Guest 42"]);
    expect(shown.getByRole("heading", { name: "Waitlist" })).toBeInTheDocument();
    click("36 more");
    expect(names(shown)).toHaveLength(42);
    expect(screen.queryByRole("button", { name: /more$/ })).not.toBeInTheDocument();
  });

  it("has what each guest answered, and how many chose what", async () => {
    isHosted(3);
    const [one, two, three] = guests(3);
    vi.mocked(fetchGuests).mockResolvedValue({
      day: "2027-02-06",
      has_email: true,
      questions: [
        { id: "f", text: "Food?", choices: ["Vegan", "None"], required: true },
        { id: "n", text: "Note?", choices: null, required: false },
      ],
      guests: [
        { ...one!, answers: ["None", "Late"] },
        { ...two!, answers: ["Vegan", null] },
        { ...three!, answers: ["None", null] },
      ],
    });
    await openPanel();
    const shown = await list();
    expect(shown.getByText("Vegan 1, None 2").textContent).toBe("Food? Vegan 1, None 2");
    expect(shown.getByText("1 answer")).toBeInTheDocument();
    const said = shown
      .getAllByRole("listitem")
      .map((item) => [...item.querySelectorAll("p")].map((line) => line.textContent));
    expect(said).toEqual([["Food? None", "Note? Late"], ["Food? Vegan"], ["Food? None"]]);
  });

  it("shows the host what guests are asked", async () => {
    isHosted(3, 0, {
      questions: [{ id: "n", text: "Allergies?", choices: null, required: false }],
    });
    await openPanel();
    fireEvent.click(await screen.findByRole("button", { name: "1 question" }));
    const dialog = within(await screen.findByRole("dialog", { name: "What guests are asked" }));
    expect(dialog.getByLabelText("Allergies? (optional)")).toBeInTheDocument();
  });

  it("lets a host take someone off, before anyone arrives", async () => {
    isHosted(2, 1);
    await openPanel();
    await list();
    click("Remove Guest 1");
    const dialog = within(await screen.findByRole("dialog", { name: "Remove Guest 1?" }));
    expect(dialog.getByText(/The next person on the waitlist gets the spot/)).toBeInTheDocument();
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(removeGuest).toHaveBeenCalledWith(5, "2027-02-06", 1));
  });

  it("has the emails of those who have a spot, as an email takes them", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    isHosted(2, 1);
    await openPanel();
    await list();
    click("Copy or download");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copy emails" }));
    expect(writeText).toHaveBeenCalledWith("guest1@andrew.cmu.edu, guest2@andrew.cmu.edu");
    expect(await screen.findByText("Copied 2 emails")).toBeVisible();
    vi.unstubAllGlobals();
  });

  it("can be copied, and says who waits", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    isHosted(1, 1);
    await openPanel();
    await list();
    click("Copy or download");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copy list" }));
    expect(writeText).toHaveBeenCalledWith(
      "Name\tEmail\tStatus\nGuest 1\tguest1@andrew.cmu.edu\tSigned up\nGuest 2\tguest2@andrew.cmu.edu\tOn the waitlist",
    );
    vi.unstubAllGlobals();
  });

  describe("can be written to", () => {
    const write = async (message: string) => {
      click("Message guests");
      fireEvent.change(await screen.findByLabelText("Message"), { target: { value: message } });
    };

    it("everyone who has a spot", async () => {
      vi.mocked(messageGuests).mockResolvedValue({ sent: 40 });
      isHosted(40, 6);
      await openPanel();
      await list();
      await write(" ");
      expect(screen.getByText(/^40 people will see this in CMU Cal/)).toBeInTheDocument();
      expect(button("Send")).toBeDisabled();
      fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Bring a mug " } });
      click("Send");
      expect(await screen.findByText("Sent to 40 people")).toBeInTheDocument();
      expect(messageGuests).toHaveBeenCalledWith(5, {
        day: "2027-02-06",
        message: "Bring a mug",
        waiting: false,
        can_reply: false,
      });
    });

    it("and those who wait, who can then answer me", async () => {
      vi.mocked(messageGuests).mockRejectedValue(new ApiError(429));
      isHosted(40, 6);
      await openPanel();
      await list();
      await write("Bring a mug");
      fireEvent.click(screen.getByRole("checkbox", { name: "Include 6 people on the waitlist" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Let guests reply to you by email" }));
      expect(screen.getByText(/^46 people will see this/)).toBeInTheDocument();
      click("Send");
      expect(await screen.findByText(/3 times a day/)).toBeInTheDocument();
      expect(vi.mocked(messageGuests).mock.lastCall![1]).toMatchObject({
        waiting: true,
        can_reply: true,
      });
    });
  });

  it("is not shown to a site admin, who may not see it", async () => {
    isAbout({ guest_list: true, can_edit: true });
    await openPanel();
    await screen.findByText("About");
    expect(fetchGuests).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Guest list" })).not.toBeInTheDocument();
  });
});

describe("the page of an event", () => {
  it("has the day as its title, and what its club is", async () => {
    await openPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      /^Board Games, ?Saturday, February 6, ?1 - 3 PM$/,
    );
    expect(screen.getByRole("link", { name: "Events" })).toHaveAttribute("href", "/events");
    await more("Show on calendar");
    expect(useRouter().push).toHaveBeenCalledWith("/?open=event-5.2027-02-06");
    expect(await screen.findByText("We play games. All are welcome!")).toBeInTheDocument();
  });

  it("says that it is canceled, to whoever has an old link", async () => {
    vi.mocked(fetchEventPage).mockImplementation(async (_, day) =>
      day
        ? canceledOf({
            canceled: "Game Night",
            host: "Board Game Club",
            day: "2027-02-04",
            message: "The room flooded.",
          })
        : page,
    );
    await openPage("2027-02-04");
    expect(await screen.findByText("This event was canceled.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Game Night,\s?Saturday/ })).toBeInTheDocument();
    expect(screen.getByText('"The room flooded."')).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Next date: Saturday, February 6" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /go/i })).not.toBeInTheDocument();
  });

  it("can be read signed out, and going leads to signing in", async () => {
    Object.assign(useAuth(), { isSignedIn: false });
    const google = "https://calendar.google.com/calendar/render";
    isAbout({ you: null, google_url: google });
    await openPage();
    expect(screen.getByRole("link", { name: "Add to Google Calendar" })).toHaveAttribute(
      "href",
      google,
    );
    expect(screen.queryByRole("link", { name: "Events" })).not.toBeInTheDocument();
    expect(screen.queryByText(/You are free/)).not.toBeInTheDocument();
    click("Sign in to attend");
    expect(useAuth().signIn).toHaveBeenCalled();
    expect(saveGoing).not.toHaveBeenCalled();
  });

  it("can be put into another calendar by whoever has not connected Google", async () => {
    const google = "https://calendar.google.com/calendar/render";
    isAbout({ google_url: google });
    await openPage();
    expect(screen.queryByRole("link", { name: "Add to Google Calendar" })).not.toBeInTheDocument();
    click("More options");
    expect(await screen.findByRole("menuitem", { name: "Add to Google Calendar" })).toHaveAttribute(
      "href",
      google,
    );
    expect(
      screen.getByRole("menuitem", { name: "Download for another calendar" }),
    ).toBeInTheDocument();
  });

  it("copies a link to this date, and on a phone opens the share sheet", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText }, share });
    await openPage();
    await more("Copy link");
    const url = `${window.location.origin}/events/5?day=2027-02-06`;
    expect(writeText).toHaveBeenCalledWith(url);
    act(() => {
      window.innerWidth = 390;
      window.dispatchEvent(new Event("resize"));
    });
    await more("Share");
    expect(share).toHaveBeenCalledWith({ title: "Board Games", url });
    vi.unstubAllGlobals();
  });

  it("of my own event is for sharing and editing, not for going", async () => {
    has();
    isAbout({
      host: { id: 40, name: "Test User", logo: null, kind: "person", course_number: null },
      can_edit: true,
      going: 0,
      you: { ...page.you!, hosting: true },
    });
    await openPage();
    expect(screen.getByText("Hosted by you")).toBeInTheDocument();
    expect(button("Edit")).toBeInTheDocument();
    expect(button("Copy link")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go" })).not.toBeInTheDocument();
  });

  it("of my club is for its host: I take no spot, and it is in my week when I want", async () => {
    has({ ...games, repeats: null, guest_list: true, hosting: true });
    const you = { ...page.you!, hosting: true };
    isAbout({ guest_list: true, spots: 1, taken: 1, repeats: null, can_edit: true, you });
    vi.mocked(fetchGuests).mockResolvedValue({
      day: "2027-02-06",
      has_email: true,
      questions: [],
      guests: [],
    });
    await openPage();
    await screen.findByRole("region", { name: "Guest list" });
    expect(button("Edit")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Sign up|Join the waitlist)$/ })).toBeNull();
    expect(screen.queryByText("We play games. All are welcome!")).not.toBeInTheDocument();
    click("More options");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Add to your calendar" }));
    await waitFor(() =>
      expect(saved()).toEqual([[{ event_id: 5, day: "2027-02-06", going: true }]]),
    );
  });

  it("of an event by two names both, once the second has accepted", async () => {
    const kgb = { id: 4, name: "KGB", logo: null, kind: "club", course_number: null } as const;
    has();
    isAbout({ asked: { ...kgb, can_answer: true, is_managed: true } });
    await openPage();
    expect(screen.queryByRole("link", { name: "KGB" })).not.toBeInTheDocument();
    isAbout({ cohost: kgb });
    expect(screen.queryByRole("button", { name: /^Go(ing)?$/ })).not.toBeInTheDocument();
    click("Accept co-hosting Board Games");
    expect(acceptHosting).toHaveBeenCalledWith(5);
    expect(await screen.findByRole("link", { name: /KGB$/ })).toHaveAttribute("href", "/clubs/4");
    expect(screen.getByRole("link", { name: /Board Game Club/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Accept/ })).not.toBeInTheDocument();
    expect(button("Go")).toBeInTheDocument();
  });
});

describe("taking an event down", () => {
  const dialog = async (name: string) => within(await screen.findByRole("dialog", { name }));
  const isMine = (event: Partial<EventType>, repeats: EventPage["repeats"]) => {
    const you = { ...page.you!, hosting: true };
    // Its number of guests leaves out who holds it.
    isAbout({ can_edit: true, going: event.tells?.date ?? 0, tells: event.tells, repeats, you });
    vi.mocked(deleteEvent).mockResolvedValue(undefined);
    vi.mocked(fetchEvent).mockResolvedValue({ id: 5, title: "GBM", ...event } as EventType);
  };

  it("is called canceling once anyone but me goes", async () => {
    has({ ...games, going: true, repeats: null });
    isMine({ tells: { date: 1, later: 1 } }, null);
    await openPage();
    await more("Cancel event");
    expect(await dialog("Cancel GBM?")).toBeDefined();
  });

  it("deletes one that nobody goes to, once I say so", async () => {
    has({ ...games, repeats: null });
    isMine({}, null);
    await openPage();
    await more("Delete event");
    const shown = await dialog("Delete GBM?");
    expect(shown.getByText(/This can't be undone/)).toBeInTheDocument();
    expect(shown.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(shown.getByRole("button", { name: "Delete event" }));
    await waitFor(() => expect(useRouter().replace).toHaveBeenCalledWith("/"));
    expect(deleteEvent).toHaveBeenCalledWith(5, {});
  });

  it("cancels the dates I choose, and tells those who go", async () => {
    const recurrence_rule = { frequency: "WEEKLY" } as RecurrenceRule;
    isMine({ tells: { date: 0, later: 12 }, guest_list: true, recurrence_rule }, "weekly");
    await openPanel();
    await more("Cancel event");
    // Nobody goes to this one.
    const shown = await dialog("Cancel GBM?");
    expect(shown.queryByRole("textbox")).not.toBeInTheDocument();
    expect(fetchEvent).toHaveBeenCalledWith(5, "2027-02-06");
    expect(shown.getByRole("radio", { name: "Only Saturday, February 6" })).toBeChecked();

    fireEvent.click(shown.getByRole("radio", { name: "This and all later dates" }));
    const canceling = await dialog("Cancel GBM?");
    expect(
      canceling.getByText("12 people will see it as canceled in CMU Cal. This can't be undone."),
    ).toBeVisible();
    fireEvent.change(canceling.getByRole("textbox"), { target: { value: "No food" } });
    fireEvent.click(canceling.getByRole("button", { name: "Cancel event" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(deleteEvent).toHaveBeenCalledWith(5, {
      dates: { from: "2027-02-06", only: false },
      message: "No food",
    });
  });
});

describe("at the door", () => {
  const door = "KEY";
  const isListed = (changes: Partial<EventPage> = {}) =>
    isAbout({ guest_list: true, repeats: null, ...changes });
  const scanned = async (day = "2027-02-06") => {
    window.history.replaceState(null, "", `/events/5?day=${day}&door=${door}`);
    await openPage(day);
  };
  const params = () => new URLSearchParams(window.location.search);

  beforeEach(() => {
    sessionStorage.clear();
    vi.setSystemTime(new Date(2027, 1, 6, 12, 30));
    has({ ...games, guest_list: true, repeats: null });
  });

  it("checks me in when I scan the code, once, until a host takes it back", async () => {
    isListed();
    vi.mocked(scanDoor).mockImplementation(async () => {
      isListed({ you: { ...page.you!, going: true, here: at(6, 12) } });
      return { here: at(6, 12), door: null, is_full: false };
    });
    await scanned();
    const shown = within(await screen.findByRole("dialog"));
    expect(shown.getByText("Checked in at 12 PM")).toBeInTheDocument();
    fireEvent.click(shown.getByRole("button", { name: "View event" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("You're checked in")).toBeInTheDocument();
    expect(vi.mocked(scanDoor).mock.calls).toEqual([
      [
        { id: 5, key: undefined },
        { day: "2027-02-06", door },
      ],
    ]);
    expect(sessionStorage).toHaveLength(0);

    isListed({ you: { ...page.you!, going: true, here: null } });
    await act(() => changed("event/"));
    expect(screen.queryByText("You're checked in")).not.toBeInTheDocument();
    expect(scanDoor).toHaveBeenCalledTimes(1);
  });

  it("says that they were there once it is over", async () => {
    isListed({ you: { ...page.you!, going: true, here: at(6, 12) } });
    vi.setSystemTime(new Date(2027, 1, 7, 12));
    await openPage("2027-02-06");
    expect(await screen.findByText("This event has ended. You were there.")).toBeInTheDocument();
    expect(screen.queryByText("You're checked in")).not.toBeInTheDocument();
  });

  it("forgets the key also after someone signed up there", async () => {
    isListed();
    vi.mocked(scanDoor).mockResolvedValue({ here: null, door: "LONGER", is_full: false });
    await scanned();
    isListed({ you: { ...page.you!, going: true, here: at(6, 12) } });
    fireEvent.click(await screen.findByRole("button", { name: "Sign up and check in" }));
    expect(await screen.findByText("Checked in at 12 PM")).toBeInTheDocument();
    expect(sessionStorage).toHaveLength(0);
  });

  it("lets someone sign up there, also after sign-ups closed", async () => {
    isListed({ signup_closes: at(6, 9) });
    vi.mocked(scanDoor).mockResolvedValue({ here: null, door: "LONGER", is_full: false });
    await scanned();
    fireEvent.click(await screen.findByRole("button", { name: "Sign up and check in" }));
    await waitFor(() =>
      expect(saved()).toEqual([
        [{ event_id: 5, day: "2027-02-06", going: true, guest_list: true, door: "LONGER" }],
      ]),
    );
  });

  it("asks the questions of the host before that, with the same button", async () => {
    const food = { id: "f", text: "Food?", choices: ["Vegan", "None"], required: true };
    isListed({ questions: [food] });
    vi.mocked(scanDoor).mockResolvedValue({ here: null, door: "LONGER", is_full: false });
    await scanned();
    fireEvent.click(await screen.findByRole("button", { name: "Sign up and check in" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Vegan" }));
    fireEvent.click(dialog.getByRole("button", { name: "Sign up and check in" }));
    await waitFor(() =>
      expect(saved()[0]![0]).toMatchObject({ door: "LONGER", answers: { f: "Vegan" } }),
    );
  });

  it("says so when someone signs up after the key was too old", async () => {
    isListed();
    vi.mocked(scanDoor).mockResolvedValueOnce({ here: null, door: "LONGER", is_full: false });
    vi.mocked(scanDoor).mockRejectedValueOnce(new ApiError(410));
    await scanned();
    isListed({ you: { ...page.you!, going: true } });
    fireEvent.click(await screen.findByRole("button", { name: "Sign up and check in" }));
    expect(await screen.findByText("This code has expired. Scan it again.")).toBeInTheDocument();
    expect(scanDoor).toHaveBeenCalledTimes(2);
  });

  it("keeps the longer key for someone who signs in first, but not in a link they send on", async () => {
    Object.assign(useAuth(), { isSignedIn: false });
    isListed({ you: null });
    vi.mocked(scanDoor).mockResolvedValue({ here: null, door: "LONGER", is_full: true });
    await scanned();
    expect(await screen.findByRole("button", { name: "Sign in to check in" })).toBeInTheDocument();
    expect(params().has("door")).toBe(false);
    expect(screen.queryByText(/is full/)).not.toBeInTheDocument();
    expect(scanDoor).toHaveBeenCalledTimes(1);

    cleanup();
    Object.assign(useAuth(), { isSignedIn: true });
    isListed();
    await openPage("2027-02-06");
    await waitFor(() => expect(scanDoor).toHaveBeenCalledTimes(2));
    expect(vi.mocked(scanDoor).mock.lastCall![1]).toEqual({ day: "2027-02-06", door: "LONGER" });
  });

  it.each([
    [410, "2027-02-06", "This code has expired. Scan it again."],
    [409, "2027-01-30", "This code was for Saturday, January 30, not for today."],
    [undefined, "2027-02-06", "Couldn't check you in."],
  ])("says why it did not work (%s)", async (status, day, text) => {
    isListed();
    vi.mocked(scanDoor).mockRejectedValue(new ApiError(status));
    await scanned(day);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("sends whoever finds it full to a host", async () => {
    isListed({ spots: 1, taken: 1 });
    vi.mocked(scanDoor).mockResolvedValue({ here: null, door: "LONGER", is_full: true });
    await scanned();
    expect(
      await screen.findByText(/^This event is full. Join the waitlist, and a host can still/),
    ).toBeInTheDocument();
    expect(button("Join waitlist")).toBeInTheDocument();
  });

  it("has its earlier dates with how many came, for the people who hold it", async () => {
    const past = [
      { event_id: 5, day: "2027-01-23", start: at(23, 13).replace("-02-", "-01-"), came: 34 },
    ];
    isListed({ past_dates: past, you: { ...page.you!, hosting: true } });
    await openPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Earlier dates" }));
    const row = screen.getByRole("link", { name: /Jan 23$/ }).closest("li");
    expect(row).toHaveTextContent("Sat, Jan 2334 came");
  });

  describe("for its hosts", () => {
    const guest = (id: number, changes = {}) => ({
      id,
      name: `Guest ${id}`,
      email: `guest${id}@andrew.cmu.edu`,
      waiting: false,
      answers: [],
      here: null,
      ...changes,
    });
    const isHosted = (guests: ReturnType<typeof guest>[]) => {
      has({ ...games, guest_list: true, repeats: null, hosting: true });
      isListed({ first_time: 0, you: { ...page.you!, hosting: true } });
      vi.mocked(fetchGuests).mockResolvedValue({
        day: "2027-02-06",
        has_email: true,
        questions: [],
        guests,
      });
    };

    it("is about checking in while they arrive, with a check for each guest", async () => {
      isHosted([guest(1), guest(2, { here: at(6, 12) })]);
      await openPanel();
      expect(await screen.findByRole("link", { name: "Check-in" })).toHaveAttribute(
        "href",
        "/events/5/door?day=2027-02-06",
      );
      expect(screen.queryByRole("button", { name: "Copy link" })).not.toBeInTheDocument();
      expect(screen.getByText("of 2 here").parentElement).toHaveTextContent("1of 2 here");
      click("Check in Guest 1");
      // Tapped twice, which does not check them out.
      click("Guest 1, checked in at 12:30 PM");
      click("Guest 2, checked in at 12 PM");
      await waitFor(() =>
        expect(vi.mocked(saveHere).mock.calls).toEqual([
          [5, "2027-02-06", 1, true],
          [5, "2027-02-06", 2, false],
        ]),
      );
    });

    it("finds one of many", async () => {
      isHosted(Array.from({ length: 20 }, (_, i) => guest(i + 1)));
      await openPanel();
      const search = await screen.findByRole("searchbox", { name: "Search guests" });
      fireEvent.change(search, { target: { value: "guest 1" } });
      expect(screen.getAllByRole("button", { name: /^Check in/ })).toHaveLength(11);
    });

    it("says who came once check-in is over, and nothing on other days", async () => {
      vi.setSystemTime(new Date(2027, 1, 7, 12));
      isHosted([guest(1), guest(2, { here: at(6, 12) }), guest(3, { waiting: true })]);
      await openPanel();
      expect((await screen.findByText("of 2 came")).parentElement).toHaveTextContent("1of 2 came");
      expect(screen.queryByRole("button", { name: /check/i })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Check-in" })).not.toBeInTheDocument();
      // Whoever was there can still be written to.
      click("Message guests");
      expect(await screen.findByText(/^1 person will see this in CMU Cal/)).toBeInTheDocument();
    });

    const openDoor = () =>
      render(
        <Providers>
          <Door id={5} day="2027-02-06" site="https://cmucal.com" />
        </Providers>,
      );

    it("shows the code, who is here and who just came", async () => {
      isHosted([]);
      const names = [{ name: "Amy B.", at: at(6, 12) }];
      vi.mocked(fetchDoor).mockResolvedValue({ key: door, here: 31, signed_up: 42, names });
      openDoor();
      expect(await screen.findByRole("img", { name: "QR code to check in" })).toBeInTheDocument();
      expect(screen.getByText("31").parentElement).toHaveTextContent("31 of 42 here");
      expect(screen.getByText("Amy B.")).toBeInTheDocument();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(useRouter().push).toHaveBeenCalledWith("/events/5?day=2027-02-06");
    });

    it("finds a guest whose phone is dead, and lets in who did not sign up", async () => {
      isHosted([guest(1), guest(2, { name: "Dee Osei", email: "dosei@andrew.cmu.edu" })]);
      vi.mocked(fetchDoor).mockResolvedValue({ key: door, here: 0, signed_up: 2, names: [] });
      openDoor();
      vi.mocked(letIn).mockResolvedValue({ id: 9, name: "jdoe", has_account: false });
      const look = async (term: string) => {
        fireEvent.click(await screen.findByRole("button", { name: "Find a guest" }));
        const dialog = within(await screen.findByRole("dialog"));
        fireEvent.change(dialog.getByLabelText("Name or Andrew ID"), { target: { value: term } });
        return dialog;
      };
      // The screen is there for everyone to read.
      let dialog = await look("d");
      expect(dialog.queryByText("Dee Osei")).toBeNull();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(useRouter().push).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      dialog = await look("dee");
      fireEvent.click(await dialog.findByRole("button", { name: /^Dee Osei/ }));
      await waitFor(() => expect(saveHere).toHaveBeenCalledWith(5, "2027-02-06", 2, true));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

      dialog = await look("jdoe");
      fireEvent.click(await dialog.findByRole("button", { name: /^Check in jdoe/ }));
      await waitFor(() => expect(letIn).toHaveBeenCalledWith(5, "2027-02-06", "jdoe"));
      expect(await screen.findByText(/^Checked in jdoe\. .* check the spelling/)).toBeVisible();
      click("Undo");
      await waitFor(() => expect(saveHere).toHaveBeenLastCalledWith(5, "2027-02-06", 9, false));
    });

    it("follows its date when that moves, and says when it is canceled", async () => {
      vi.useFakeTimers({ now: new Date(2027, 1, 6, 12, 30) });
      const look = () => act(() => vi.advanceTimersByTimeAsync(16_000));
      isHosted([]);
      vi.mocked(fetchDoor).mockImplementation(async (_, day) => {
        if (day !== "2027-02-07") throw new ApiError(404);
        return { key: null, here: 0, signed_up: 42, names: [] };
      });
      openDoor();
      await look();
      const you = { ...page.you!, hosting: true };
      isListed({ you, date: date(7), next_dates: [date(7)] });
      await look();
      expect(screen.getByText("Check-in opens Sunday, February 7 at 11 AM")).toBeInTheDocument();

      vi.mocked(fetchEventPage).mockResolvedValue(canceledOf());
      await look();
      expect(screen.getByText("This event was canceled.")).toBeInTheDocument();
    });

    it("says that it is offline once the code is too old, also when nothing answers", async () => {
      vi.useFakeTimers({ now: new Date(2027, 1, 6, 12, 30) });
      isHosted([]);
      vi.mocked(fetchDoor).mockResolvedValue({ key: door, here: 0, signed_up: 1, names: [] });
      openDoor();
      await act(() => vi.advanceTimersByTimeAsync(5000));
      vi.mocked(fetchDoor).mockReturnValue(new Promise(() => undefined));
      await act(() => vi.advanceTimersByTimeAsync(9000));
      expect(screen.getByRole("img", { name: "QR code to check in" })).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(12_000));
      expect(screen.getByText(/^Couldn't connect/)).toBeInTheDocument();
    });

    it("has no code before the door is open, nor for someone else", async () => {
      vi.setSystemTime(new Date(2027, 1, 5, 12));
      isHosted([]);
      vi.mocked(fetchDoor).mockResolvedValue({ key: null, here: 0, signed_up: 42, names: [] });
      openDoor();
      expect(
        await screen.findByText("Check-in opens Saturday, February 6 at 11 AM"),
      ).toBeInTheDocument();
      cleanup();
      forgetAll();
      vi.mocked(fetchDoor).mockClear();
      isListed();
      openDoor();
      expect(await screen.findByText("Only the hosts can check people in")).toBeInTheDocument();
      expect(fetchDoor).not.toHaveBeenCalled();
    });
  });
});

it("has the keyboard on the button of what someone wanted to go to before they signed in, once", async () => {
  sessionStorage.setItem("go", "5/2027-02-02");
  vi.resetModules();
  const { focusIfWanted } = await import("../app/utils/wanted");
  const button = document.createElement("button");
  document.body.append(button);
  const session = (day: string) => ({ event_id: 5, day }) as Session;
  focusIfWanted(session("2027-02-09"))(button);
  expect(button).not.toHaveFocus();
  focusIfWanted(session("2027-02-02"))(button);
  expect(button).toHaveFocus();
  button.blur();
  focusIfWanted(session("2027-02-02"))(button);
  expect(button).not.toHaveFocus();
  expect(sessionStorage.getItem("go")).toBeNull();
});
