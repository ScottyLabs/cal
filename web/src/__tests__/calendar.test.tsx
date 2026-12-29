import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import Calendar from "../app/components/calendar/Calendar";
import OwnEvent from "../app/components/event/OwnEvent";
import DayPanel from "../app/components/calendar/DayPanel";
import FreePanel from "../app/components/calendar/FreePanel";
import { useOpen } from "../app/hooks/useOpen";
import { memory } from "../app/hooks/useRemembered";
import { fetchAcademicDates } from "../app/utils/api/academicDates";
import { fetchWalks } from "../app/utils/api/places";
import { fetchSessions, saveGoing } from "../app/utils/api/calendar";
import {
  checkGoogleAuthStatus,
  fetchGoogleEvents,
  listGoogleCalendars,
} from "../app/utils/api/googleCalendar";
import { getSchedule } from "../app/utils/api/schedules";
import { dayKey } from "../app/utils/days";
import type { Session } from "../app/utils/session";
import { useCalendar, useOpenHost } from "../context/CalendarContext";
import Providers from "../app/components/frame/Providers";

vi.mock("../app/utils/api/calendar");
vi.mock("../app/utils/api/schedules");
vi.mock("../app/utils/api/googleCalendar");

const PITTSBURGH = "Pittsburgh, Pennsylvania";
const COURSE = "15-122 Principles of Imperative Computation";

function session(id: number, start: Date, more: Partial<Session> = {}): Session {
  return {
    event_id: id,
    day: dayKey(start),
    title: "Board Games",
    start: start.toISOString(),
    end: new Date(start.getTime() + 60 * 60_000).toISOString(),
    all_day: false,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    location: "CUC",
    host_id: 9,
    host: "Board Game Club",
    kind: "event",
    repeats: "weekly",
    going: false,
    every: false,
    ...more,
  };
}

const section = (id: number, name: string, start: Date, going = false) =>
  session(id, start, {
    kind: "class",
    host_id: 1,
    host: COURSE,
    title: `15122 ${name}`,
    section: name,
    semester: "Spring_27",
    location: "Pittsburgh, Pennsylvania",
    going,
    every: going,
  });

const officeHours = (id: number, start: Date, hours: number) =>
  session(id, start, {
    kind: "help",
    host_id: 1,
    course_id: 1,
    host: COURSE,
    title: "15-122 Office Hours",
    end: new Date(start.getTime() + hours * 3_600_000).toISOString(),
  });

// Tuesday, February 2 is today, at 10.
const at = (hour: number, day = 2) => new Date(2027, 1, day, 0, hour * 60);
const answer = (...sessions: Session[]) => vi.mocked(fetchSessions).mockResolvedValue(sessions);

const SESSIONS = [
  section(1, "B", at(11), true),
  section(2, "C", at(11)),
  section(3, "D", at(13)),
  officeHours(4, at(14), 2),
  officeHours(5, at(15), 2),
  session(6, at(18)),
  session(7, at(11.5), { host_id: 77, host: "KGB", title: "Capture the Flag" }),
  session(8, at(12, 5), { host_id: 77, host: "KGB", title: "Pizza" }),
];

/** The calendar with what is beside it, as in the frame. */
function Page({ host }: { host?: number }) {
  const { open } = useOpen();
  useOpenHost(host, true);
  return (
    <>
      <main>
        <Calendar />
      </main>
      <aside>
        {open?.kind === "free" && <FreePanel {...open} />}
        {open?.kind === "own" && <OwnEvent />}
        {!open && <DayPanel />}
      </aside>
    </>
  );
}

function show({ width = 1440, host }: { width?: number; host?: number } = {}) {
  window.innerWidth = width;
  render(
    <Providers>
      <Page host={host} />
    </Providers>,
  );
}

const week = () => within(screen.getByRole("main"));
const panel = () => within(screen.getByRole("complementary"));
const block = (name: RegExp) => week().findByRole("link", { name });
const choose = (view: string) =>
  fireEvent.change(week().getByRole("combobox", { name: "View" }), { target: { value: view } });
const press = (name: string) => fireEvent.click(week().getByRole("button", { name }));
/** What the list of a day says, line by line, without the times at its left. */
const lines = (list: HTMLElement) =>
  within(list)
    .getAllByRole("listitem")
    .map((item) => (item.lastElementChild ?? item).textContent.replaceAll("\u00A0", " "));

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  memory.clear();
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: at(10) });
  vi.mocked(getSchedule).mockResolvedValue({
    schedule_id: 1,
    courses: [
      {
        org_id: 1,
        name: COURSE,
        terms: [
          {
            semester: "Spring_27",
            sections: [
              { name: "Lec", is_lecture: true, first_day: "2027-01-11", location: PITTSBURGH },
            ],
            chosen: [],
          },
        ],
      } as never,
    ],
    clubs: [{ org_id: 9, name: "Board Game Club", logo: null }],
  });
  answer(...SESSIONS);
  vi.mocked(fetchAcademicDates).mockResolvedValue([]);
  vi.mocked(checkGoogleAuthStatus).mockResolvedValue({ authorized: false, expired: false });
  // Fetched once for all tests.
  vi.mocked(fetchWalks).mockResolvedValue({ DH: { TEP: 900 } });
  vi.mocked(saveGoing).mockResolvedValue({} as never);
});

it("shows what I go to and what is open to me, and opens it beside the week", async () => {
  show();
  const mine = await block(/^15-122 Recitation B, Tue, Feb 2, .*, going$/);
  expect(mine).toHaveTextContent("15-122Recitation B");
  expect(await block(/^Board Games, (?!.*going)/)).toBeInTheDocument();
  expect(week().queryByRole("link", { name: /^15-122 C/ })).not.toBeInTheDocument();
  expect(week().queryByRole("link", { name: /^Pizza/ })).not.toBeInTheDocument();
  expect(week().queryByText(/Pittsburgh/)).not.toBeInTheDocument();

  fireEvent.click(mine);
  expect(window.location.search).toBe("?open=15-122.1.2027-02-02");
  expect(mine).toHaveAttribute("aria-current", "true");
  // The other sections are around the one that is open.
  expect(await block(/^15-122 C, (?!.*going)/)).toHaveTextContent("C");
});

it("joins office hours that overlap, which opens the course", async () => {
  show();
  const joined = await block(/^15-122 office hours, .*2 - 5 PM$/);
  expect(joined).toHaveTextContent("15-122 OH");
  fireEvent.click(joined);
  expect(window.location.search).toBe("?open=15-122");
});

it("shows every section and all office hours of an open course, and dims the rest", async () => {
  show({ host: 1 });
  expect(await block(/^15-122 D/)).not.toHaveClass("is-dimmed");
  expect(week().getAllByRole("link", { name: /^15-122 office hours/ })).toHaveLength(2);
  expect(await block(/^Board Games/)).toHaveClass("is-dimmed");
});

it("lists today in order of time, with what is next, free time, and all of campus", async () => {
  show();
  expect(await panel().findByRole("heading", { name: "Today" })).toBeInTheDocument();
  expect(panel().getByText("Tuesday, February 2")).toBeInTheDocument();
  expect(lines(await panel().findByRole("list"))).toEqual([
    "15-122 B in 1 hr",
    "Free 10 - 11 AM",
    "15-122Recitation BGoing",
    "KCapture the FlagCUCKGBOverlaps 15-122 BGo",
    "Free 12 - 11 PM",
    "15-122Office hoursCUC",
    "BBoard GamesCUCBoard Game ClubGo",
  ]);
});

it("says in red when two things are too far apart, right above the second", async () => {
  answer(
    session(20, at(11), { going: true, title: "Origami", location: "DH 1212" }),
    session(21, at(12 + 6 / 60), { going: true, title: "Chess", location: "TEP 1403" }),
  );
  show();
  const far = await panel().findByText("12 min walk to TEP, 6 min break");
  expect(far).toHaveClass("text-now");
  expect(far.nextElementSibling).toHaveTextContent("Chess");
});

it("says how long the walk to the next thing is", async () => {
  vi.mocked(fetchWalks).mockResolvedValue({ DH: { TEP: 400 } });
  answer(
    session(20, at(9), { going: true, title: "Origami", location: "DH 1212" }),
    session(21, at(10.5), { going: true, title: "Chess", location: "TEP 1403" }),
  );
  show();
  expect(await panel().findByText("Chess in 30 min, 5 min walk")).toBeInTheDocument();
});

it("goes to something from the list, which fills it in and splits the free time", async () => {
  show();
  const go = await panel().findByRole("button", { name: /^Go to Board Games/ });
  answer(...SESSIONS.map((s) => (s.event_id === 6 ? { ...s, going: true } : s)));
  go.focus();
  fireEvent.click(go);
  expect(await block(/^Board Games, .*, going$/)).toHaveClass("host-tint");
  expect(await panel().findByRole("link", { name: "Free 12 - 6 PM" })).toBeInTheDocument();
  expect(panel().getByRole("button", { name: /^Going to Board Games/ })).toHaveFocus();
  expect(saveGoing).toHaveBeenLastCalledWith(1, [{ event_id: 6, day: "2027-02-02", going: true }]);
});

it("keeps a class that I skip once, with two ways back", async () => {
  answer(section(1, "B", at(11), true), section(2, "C", at(11)));
  show();
  await block(/^15-122 Recitation B, .*, going$/);
  fireEvent.click(await panel().findByRole("button", { name: /^Going to 15-122 B/ }));
  answer({ ...section(1, "B", at(11)), every: true }, section(2, "C", at(11)));
  expect(await block(/^15-122 Recitation B, Tue, Feb 2, 11 AM - 12 PM$/)).toHaveClass("is-open");
  expect(await panel().findByRole("button", { name: /^Go to 15-122 B/ })).toBeInTheDocument();

  expect(screen.getByText("Skipped Tue, Feb 2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  await waitFor(() =>
    expect(saveGoing).toHaveBeenLastCalledWith(1, [
      { event_id: 1, day: "2027-02-02", going: true },
    ]),
  );
});

it("shows what is canceled, and leaves its time free", async () => {
  answer(...SESSIONS.map((s) => (s.event_id === 6 ? { ...s, repeats: null, canceled: true } : s)));
  show();
  expect(await block(/^Board Games, .*, canceled$/)).toHaveTextContent("Canceled");
  const row = panel().getByRole("link", { name: /Board Games/ });
  expect(row).toHaveTextContent("Canceled");
  expect(panel().queryByRole("button", { name: /Board Games/ })).not.toBeInTheDocument();
});

it("leaves signing up for a guest list to the event", async () => {
  answer(session(6, at(18), { guest_list: true }));
  show();
  fireEvent.click(await panel().findByRole("link", { name: /^Sign up for Board Games/ }));
  expect(window.location.search).toBe("?open=event-6.2027-02-02");
  expect(saveGoing).not.toHaveBeenCalled();
});

it("leads to the event where people sign up elsewhere, and offers nothing once it is too late", async () => {
  const closed = { guest_list: true, signup_closes: new Date(2027, 1, 2, 9).toISOString() };
  answer(
    session(6, at(18), { signup_url: "https://forms.test/1" }),
    session(7, at(19), { ...closed, title: "Workshop" }),
  );
  show();
  expect(await panel().findByRole("link", { name: /^Sign up for Board Games/ })).toBeVisible();
  const row = panel().getByRole("link", { name: /^Workshop/ });
  expect(row).toHaveTextContent("CUC, sign-ups closed");
  expect(panel().queryByRole("link", { name: /^Sign up for Workshop/ })).toBeNull();
});

it("says the hours of every row beside it", async () => {
  answer(
    session(6, at(18)),
    session(7, at(18), { title: "Chess" }),
    session(8, at(18), { title: "Film", end: at(21).toISOString() }),
  );
  show();
  await panel().findByRole("link", { name: /^Film/ });
  const hours = [/^Board Games/, /^Chess/, /^Film/].map((name) => {
    const { firstElementChild: when } = panel().getByRole("link", { name }).closest("li")!;
    return when!.textContent;
  });
  expect(hours).toEqual(["6 PM to 7 PM", "6 PM to 7 PM", "6 PM to 9 PM"]);
});

it("shows where something of the list would be, only while it is pointed at", async () => {
  show();
  const row = await panel().findByRole("link", { name: /Capture the Flag/ });
  expect(week().queryByText("Capture the Flag")).not.toBeInTheDocument();
  act(() => row.focus());
  expect(week().getByText("Capture the Flag")).toBeInTheDocument();
  act(() => row.blur());
  expect(week().queryByText("Capture the Flag")).not.toBeInTheDocument();
});

it("lists what fits in free time, and offers to host something", async () => {
  show();
  fireEvent.click(await block(/^Free 12 - 11 PM, Tue, Feb 2$/));
  expect(window.location.search).toBe("?open=free-2027-02-02.720.1380");
  expect(panel().getByRole("heading", { name: "Free 12 - 11 PM" })).toBeInTheDocument();
  expect(panel().getByText("Tuesday, February 2, 11 hr")).toBeInTheDocument();
  expect(panel().getAllByRole("list").flatMap(lines)).toEqual([
    "BBoard GamesCUCBoard Game ClubGo",
    "15-122Office hoursCUCGo",
    "15-122Office hoursCUCGo",
    "15-122Recitation D",
  ]);
  // The week steps back, and what can be dropped in to is only in the list.
  expect(await block(/^Board Games/)).toHaveClass("is-dimmed");
  expect(week().queryByRole("link", { name: /office hours/ })).not.toBeInTheDocument();

  fireEvent.click(panel().getByRole("button", { name: "Host an event" }));
  expect(window.location.search).toBe("?open=draft");
});

it("hides the office hours of other courses while a course is open", async () => {
  window.history.replaceState(null, "", "/?open=15-122");
  answer(officeHours(4, at(14), 2), {
    ...officeHours(5, at(16), 2),
    course_id: 9,
    host_id: 9,
    host: "21-241 Matrices",
  });
  show({ host: 1 });
  expect(await block(/^15-122 office hours/)).toBeInTheDocument();
  expect(week().queryByRole("link", { name: /^21-241/ })).not.toBeInTheDocument();
});

it("keeps the free time of a week out of the way of the Tab key, and offers it in the day", async () => {
  show();
  const slots = await week().findAllByRole("link", { name: /^Free/ });
  expect(slots.every((slot) => slot.tabIndex === -1)).toBe(true);
  fireEvent.click(week().getByRole("button", { name: "Fri, Feb 5, 1 event on campus" }));
  expect(panel().getByRole("heading", { name: "Friday" })).toBeInTheDocument();
  expect(panel().getByRole("link", { name: "Free 8 AM - 11 PM" }).tabIndex).toBe(0);
});

it("shows the day in place of what is open when its date is clicked", async () => {
  show();
  fireEvent.click(await block(/^Board Games/));
  expect(panel().queryByRole("heading")).not.toBeInTheDocument();
  press("Fri, Feb 5, 1 event on campus");
  expect(await panel().findByRole("heading", { name: "Friday" })).toBeInTheDocument();
  // A reload comes back to that day.
  expect(window.location.search).toBe("?day=2027-02-05");
});

it("has the days of an event without hours above them, and its own Google events", async () => {
  answer(
    session(30, at(0, 3), {
      title: "Carnival",
      all_day: true,
      end: at(0, 5).toISOString(),
    }),
    section(1, "B", at(15), true),
  );
  const own = (id: string, hour: number, busy: boolean) => ({
    id,
    title: id,
    start: at(hour).toISOString(),
    end: at(hour + 1).toISOString(),
    busy,
    link: `https://calendar.google.com/${id}`,
    calendarId: "me",
  });
  vi.mocked(checkGoogleAuthStatus).mockResolvedValue({ authorized: true, expired: false });
  vi.mocked(listGoogleCalendars).mockResolvedValue([{ id: "me", primary: true } as never]);
  vi.mocked(fetchGoogleEvents).mockResolvedValue({
    events: [own("Dentist", 15, true), own("Maybe a run", 18, false)],
    failed: [],
  });
  show();
  expect(await week().findAllByRole("link", { name: /^Carnival/ })).toHaveLength(2);
  const dentist = await block(/^Dentist, Tue, Feb 2, 3 - 4 PM$/);
  // Only what they are busy with takes their time.
  expect(await block(/^Maybe a run/)).toHaveClass("is-open");
  expect(await block(/^Free 4 - 11 PM/)).toBeInTheDocument();
  fireEvent.click(dentist);
  expect(window.location.search).toMatch(/^\?open=own-\d+$/);
  expect(panel().getByRole("link", { name: "Google Calendar" })).toHaveAttribute(
    "href",
    "https://calendar.google.com/Dentist",
  );
  expect(panel().getByText("Overlaps 15-122 B")).toBeInTheDocument();
});

it("goes from an empty week to the first day of classes", async () => {
  answer();
  vi.mocked(getSchedule).mockResolvedValue({
    schedule_id: 1,
    courses: [
      {
        org_id: 1,
        name: COURSE,
        terms: [
          {
            sections: [
              { name: "A", first_day: "2027-02-28", location: "Doha, Qatar" },
              { name: "B", first_day: "2027-03-08", location: PITTSBURGH },
            ],
            chosen: [],
          },
        ] as never,
      },
    ],
    clubs: [],
  });
  show();
  expect(await week().findByText(/No events this week/)).toBeInTheDocument();
  press("Classes start Mon, Mar 8");
  expect(week().getByRole("heading")).toHaveTextContent("March 2027");
  expect(week().getByRole("button", { name: "Mon, Mar 8" })).toBeInTheDocument();
  // On its Sunday there is no 2 AM, but on the other days.
  press("Next week");
  expect(week().getByText("2 AM")).toBeInTheDocument();
});

it("says nothing about an empty week in which the university has something", async () => {
  const finals = { day: "2027-02-04", name: "Final exams", note: null };
  vi.mocked(fetchAcademicDates).mockResolvedValue([finals]);
  answer();
  show();
  expect(await week().findByRole("button", { name: /^Final exams/ })).toBeInTheDocument();
  await waitFor(() => expect(week().queryByText(/^No events/)).not.toBeInTheDocument());
  press("Next week");
  expect(await week().findByText(/^No events this week/)).toBeInTheDocument();
});

it("does not say that nothing is on when it is only not mine", async () => {
  answer(session(1, at(18), { host_id: 5, host: "KGB" }));
  show();
  expect(await week().findByText(/Nothing on your calendar this week/)).toBeInTheDocument();
  expect(week().getByRole("link", { name: "See 1 event on campus" })).toBeInTheDocument();
});

it("shows the new day to someone who comes back to an open tab the next morning", async () => {
  show();
  expect(await panel().findByRole("heading", { name: "Today" })).toBeInTheDocument();
  vi.setSystemTime(at(9, 3));
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(panel().getByRole("heading", { name: "Today" })).toBeInTheDocument();
  expect(panel().getByText("Wednesday, February 3")).toBeInTheDocument();
  // Another day that they were looking at stays.
  press("Fri, Feb 5, 1 event on campus");
  vi.setSystemTime(at(9, 4));
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(panel().getByText("Friday, February 5")).toBeInTheDocument();
});

it("knows nothing about free time or an empty week before the answer", async () => {
  vi.mocked(fetchSessions).mockReturnValue(new Promise(() => undefined));
  show();
  await waitFor(() => expect(fetchSessions).toHaveBeenCalled());
  expect(screen.queryByText(/Free|Nothing/)).not.toBeInTheDocument();
});

it("offers another try when the calendar does not load", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(fetchSessions).mockRejectedValue(new Error("offline"));
  show();
  expect(await week().findByText("Couldn't load your calendar.")).toBeInTheDocument();
  // Once, over a week where nothing is said to be free.
  expect(screen.getAllByText("Couldn't load your calendar.")).toHaveLength(1);
  expect(screen.queryByLabelText(/^Free/)).not.toBeInTheDocument();
  answer(...SESSIONS);
  press("Try again");
  expect(await block(/^15-122 Recitation B/)).toBeInTheDocument();
});

it("begins on the day in its address", async () => {
  window.history.replaceState(null, "", "/?day=2027-02-19");
  show();
  await waitFor(() =>
    expect(fetchSessions).toHaveBeenCalledWith(
      expect.objectContaining({ start: "2027-02-13", end: "2027-02-22" }),
    ),
  );
});

it("keeps what is there without a connection, and loads it again once there is one", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  // Of a series that the person goes to, but not on Thursday.
  const [tuesday, thursday] = [session(6, at(18)), session(6, at(18, 4))];
  answer({ ...tuesday, going: true, every: true }, { ...thursday, every: true });
  function Every() {
    const { go } = useCalendar();
    return (
      <button onClick={() => void go({ session: tuesday, going: true, every: true })}>Every</button>
    );
  }
  window.innerWidth = 1440;
  render(
    <Providers>
      <Page />
      <Every />
    </Providers>,
  );
  await block(/^Board Games, Tue.*going$/);
  vi.mocked(fetchSessions).mockRejectedValue(new Error("offline"));
  vi.mocked(saveGoing).mockRejectedValue(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: "Every" }));
  expect(await block(/^Board Games, Thu.*going$/)).toBeInTheDocument();
  expect(await screen.findByText("Couldn't save your change")).toBeInTheDocument();
  // Each date is as it was, because nothing is saved.
  expect(await block(/^Board Games, Thu, Feb 4, 6 - 7 PM$/)).toBeInTheDocument();
  expect(await block(/^Board Games, Tue.*going$/)).toBeInTheDocument();
  expect(week().queryByText("Couldn't load your calendar.")).not.toBeInTheDocument();

  const calls = vi.mocked(fetchSessions).mock.calls.length;
  answer(...SESSIONS);
  fireEvent(window, new Event("online"));
  await waitFor(() => expect(vi.mocked(fetchSessions).mock.calls.length).toBeGreaterThan(calls));
});

it("shows a month, and opens a day of it", async () => {
  answer(
    ...[8, 9, 10, 11, 12].map((hour, i) => session(20 + i, at(hour, 5), { title: `Event ${i}` })),
  );
  show();
  await block(/^Event 0/);
  choose("month");
  expect(week().getByRole("heading")).toHaveTextContent("February 2027");
  fireEvent.click(await week().findByRole("button", { name: "2 more" }));
  expect(week().getByRole("group", { name: "Fri, Feb 5" })).toBeInTheDocument();
  expect(week().queryByRole("group", { name: "Thu, Feb 4" })).not.toBeInTheDocument();
  expect(await block(/^Event 4/)).toBeInTheDocument();
});

it("leaves office hours out of a month", async () => {
  show();
  await block(/^15-122 office hours/);
  choose("month");
  expect(await block(/^Board Games/)).toBeInTheDocument();
  expect(week().queryByRole("link", { name: /office hours/ })).not.toBeInTheDocument();
});

it("says what the university says about a day: in the week, the month, and the day itself", async () => {
  const date = (day: number, name: string, note: string | null = null) => ({
    day: dayKey(at(0, day)),
    name,
    note,
  });
  vi.mocked(fetchAcademicDates).mockResolvedValue([
    date(2, "Add deadline", "The last day to add a course."),
    date(2, "Mini-3 drop deadline"),
    ...[3, 4, 5].map((day) => date(day, "Winter Carnival", "No classes.")),
  ]);
  show();
  expect(await panel().findByText("The last day to add a course.")).toBeInTheDocument();
  // They take no mini.
  expect(screen.queryByText("Mini-3 drop deadline")).not.toBeInTheDocument();
  // It is not something to go to.
  expect(week().queryByRole("link", { name: /Add deadline/ })).not.toBeInTheDocument();

  press("Winter Carnival, Wed, Feb 3, to Fri, Feb 5");
  expect(panel().getByText("Wednesday, February 3")).toBeInTheDocument();
  expect(panel().getByText("No classes.")).toBeInTheDocument();

  choose("month");
  expect(week().getAllByText("Winter Carnival")).toHaveLength(1);
});

it("moves by week and back to today, and names both months", async () => {
  show();
  await block(/^15-122 Recitation B/);
  expect(week().getByRole("heading")).toHaveTextContent("Jan - Feb 2027");
  press("Next week");
  expect(week().getByRole("heading")).toHaveTextContent("February 2027");
  expect(panel().getByText("February 9")).toBeInTheDocument();
  press("Today");
  expect(panel().getByRole("heading", { name: "Today" })).toBeInTheDocument();
});

it("has a week on a tablet, where a day is a list because no panel says what is on", async () => {
  show({ width: 820 });
  expect(await week().findByRole("group", { name: "Fri, Feb 5" })).toBeInTheDocument();
  fireEvent.click(week().getByRole("button", { name: /^Fri, Feb 5/ }));
  expect(week().getByRole("heading")).toHaveTextContent("Friday Feb 5");
  expect(lines(await week().findByRole("list"))).toContain("KPizzaCUCKGBGo");
  choose("week");
  expect(await week().findByRole("group", { name: "Fri, Feb 5" })).toBeInTheDocument();
});

it("is a list of one day under its week on phones", async () => {
  show({ width: 390 });
  expect(week().getByRole("heading")).toHaveTextContent("Today Feb 2");
  const list = await week().findByRole("list");
  expect(lines(list)[0]).toBe("15-122 B in 1 hr");

  press("Fri, Feb 5");
  expect(week().getByRole("heading")).toHaveTextContent("Friday Feb 5");
  expect(lines(week().getByRole("list"))).toEqual(["Free 8 AM - 11 PM", "KPizzaCUCKGBGo"]);
  press("Next week");
  expect(week().getByRole("button", { name: "Fri, Feb 12" })).toHaveAttribute(
    "aria-current",
    "date",
  );
  press("Friday Feb 12, show the month");
  expect(week().getByRole("heading")).toHaveTextContent(/^Feb$/);
  press("February 2027, show the day");
  press("Today");
  expect(week().getByRole("heading")).toHaveTextContent("Today Feb 2");
  expect(week().queryByRole("button", { name: "Today" })).not.toBeInTheDocument();
  press("Host an event");
  expect(window.location.search).toBe("?view=day&open=draft");
});

it("follows a finger: the list by a day, the strip by a week, and neither when it scrolls", async () => {
  show({ width: 390 });
  const swipe = (from: HTMLElement, x: number, y = 0) => {
    fireEvent.touchStart(from, { touches: [{ clientX: 200, clientY: 200 }] });
    fireEvent.touchEnd(from, { changedTouches: [{ clientX: 200 + x, clientY: 200 + y }] });
  };
  const list = await week().findByRole("list");
  swipe(list, -80, 60);
  expect(week().getByRole("heading")).toHaveTextContent("Today");
  swipe(list, -80);
  expect(week().getByRole("heading")).toHaveTextContent("Tomorrow Feb 3");
  swipe(week().getByRole("button", { name: "Wed, Feb 3" }), 80);
  expect(week().getByRole("heading")).toHaveTextContent("Wednesday Jan 27");
});
