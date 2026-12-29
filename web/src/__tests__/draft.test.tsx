import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../app/utils/api/api";
import { forgetAll } from "../app/data/store";
import OpenPanel from "../app/components/frame/OpenPanel";
import OpenLink from "../app/components/OpenLink";
import type { EventType } from "../app/types/EventType";
import { fetchSessions } from "../app/utils/api/calendar";
import {
  askHost,
  createEvent,
  fetchEvent,
  savePicture,
  scanFlyer,
  updateEvent,
} from "../app/utils/api/events";
import { createPlan, fetchPlans } from "../app/utils/api/plans";
import { getFreeTimes } from "../app/utils/api/organizations";
import { getMyCategories } from "../app/utils/api/users";
import toJpeg, { toPoster } from "../app/utils/toJpeg";
import type { Session } from "../app/utils/session";
import { useDraft } from "../context/DraftContext";
import Providers from "../app/components/frame/Providers";

// Formats of times are made once, when their file is loaded.
vi.hoisted(() => (process.env.TZ = "America/New_York"));
vi.mock("../app/utils/api/calendar");
vi.mock("../app/utils/api/events");
vi.mock("../app/utils/api/plans");
vi.mock("../app/utils/api/users");
vi.mock("../app/utils/toJpeg");
vi.mock("../app/utils/api/organizations", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getFreeTimes: vi.fn(),
}));

const meetings = {
  id: 5,
  name: "Meetings",
  org_id: "2",
  organization_name: "ScottyLabs",
};
const social = { ...meetings, id: 6, name: "Social" };

// 6 to 7 PM in Pittsburgh.
const gbm: EventType = {
  id: 1,
  title: "GBM",
  start_datetime: "2027-01-14T23:00:00.000Z",
  end_datetime: "2027-01-15T00:00:00.000Z",
  is_all_day: false,
  event_timezone: "America/New_York",
  location: "DH 1212",
  org_id: "2",
  org: "ScottyLabs",
  org_type: "CLUB",
  category_id: "5",
  recurrence_rule: null,
};
const weekly = {
  frequency: "WEEKLY",
  interval: 1,
  count: null,
  until: "2027-05-01T03:59:59.000Z",
  by_day: ["TH"],
  by_month: null,
  by_month_day: null,
} as const;
const onThursdays = { ...weekly, by_day: ["TH"] };

const at = (day: number, hour: number) => new Date(2027, 0, day, 0, hour * 60);

/** What the calendar and the menus do. */
function Page() {
  const { start, place, edit, copy, block } = useDraft();
  return (
    <>
      <button onClick={() => start()}>Host</button>
      <button onClick={() => start(social)}>Host for Social</button>
      <button onClick={() => place({ start: at(14, 18), end: at(14, 19.5) })}>Drag Thursday</button>
      <button onClick={() => place({ start: at(15, 20), end: at(15, 21) })}>Drag Friday</button>
      <button onClick={() => void edit(1, "2027-01-14")}>Edit GBM</button>
      <button onClick={() => void copy(1)}>Use GBM again</button>
      <OpenLink to={{ kind: "club", id: 9 }}>Another club</OpenLink>
      <output data-testid="block">
        {block && `${block.title || "New event"} ${block.start.toString().slice(0, 21)}`}
      </output>
      <aside>
        <OpenPanel />
      </aside>
    </>
  );
}

const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: RegExp) => screen.getAllByRole("button", { name });
/** Opens the line about it, and the one that was open closes. */
const openLine = (name: "When" | "Location" | "Who can come" | "Repeats" | "Description") => {
  const isLine = (text: string) =>
    text.startsWith(`${name}: `) ||
    [name, `Add a ${name.toLowerCase()}`, name === "Repeats" && "Does not repeat"].includes(text);
  fireEvent.click(screen.getByRole("button", { name: isLine }));
};
const write = (name: "Location" | "Description", value: string) => {
  openLine(name);
  type(name, value);
};
const pick = async (menu: RegExp, item: string | RegExp) => {
  click(menu);
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
};
const onlyWithLink = () => pick(/^Who can see it/, /^Only people with the link/);
/** The line that says who can come. */
const who = () => screen.getByRole("button", { name: /^Who can come/ });
const created = () => vi.mocked(createEvent).mock.calls[0]![0];
const updated = () => vi.mocked(updateEvent).mock.calls[0]![1];
// One router for every test.
const router = { push: vi.fn(), replace: vi.fn() };
function Router() {
  Object.assign(useRouter(), router);
  return null;
}

async function open(button: string) {
  render(
    <Providers>
      <Router />
      <Page />
    </Providers>,
  );
  await act(async () => click(button));
}

async function edit(changes: Partial<EventType> = {}) {
  vi.mocked(fetchEvent).mockResolvedValue({ ...gbm, ...changes });
  await open("Edit GBM");
  await screen.findByRole("button", { name: "Save" });
}

/** Chooses which dates a change is for, and saves it. */
async function saveFor(dates: RegExp) {
  const dialog = within(await screen.findByRole("dialog", { name: "Save changes?" }));
  fireEvent.click(dialog.getByRole("radio", { name: dates }));
  fireEvent.click(dialog.getByRole("button", { name: "Save" }));
}

/** Of an event that repeats. */
async function saveLater() {
  click("Save");
  await saveFor(/^This and all later dates/);
  await waitFor(() => expect(updateEvent).toHaveBeenCalled());
}

const PICTURE = "data:image/jpeg;paper=1b3a2f;base64,AAAA";
const flyer = {
  title: "Origami Night",
  date: "2027-01-22",
  start_time: "18:30",
  end_time: "20:00",
  weekly: false,
  location: "DH 1212",
  description: "Free food",
  kinds: ["food" as const],
};
const scan = () =>
  act(async () => {
    fireEvent.change(screen.getByLabelText("Poster"), {
      target: { files: [new File([], "a.jpg")] },
    });
  });

const refuse = (status: number, error?: string) => new ApiError(status, { error });

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  window.innerWidth = 1440;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 0, 12, 10) });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(fetchSessions).mockResolvedValue([]);
  vi.mocked(getMyCategories).mockResolvedValue([]);
  vi.mocked(fetchPlans).mockResolvedValue([]);
  vi.mocked(createEvent).mockResolvedValue({ event_id: 7, key: null });
  vi.mocked(updateEvent).mockResolvedValue(gbm);
  vi.mocked(getFreeTimes).mockResolvedValue(undefined);
  // The names of clubs and courses are only asked for once.
  const names: Record<string, unknown> = {
    "/clubs": [{ id: 4, name: "KGB", logo: null, managed: true }],
    "/courses/names": [],
  };
  vi.spyOn(api, "get").mockImplementation(async (path) => {
    if (path in names) return { data: names[path] };
    throw new Error("Network Error");
  });
});

afterEach(() => {
  process.env.TZ = "America/New_York";
  vi.useRealTimers();
});

describe("a new event", () => {
  it("starts where it was drawn on the week, and is published under my own name", async () => {
    await open("Drag Thursday");
    expect(field("Event name")).toHaveFocus();
    expect(screen.getByTestId("block")).toHaveTextContent("New event Thu Jan 14 2027 18:00");
    type("Event name", "Dumpling night");
    expect(screen.getByTestId("block")).toHaveTextContent("Dumpling night");
    write("Location", "Morewood kitchen");
    click("Publish");

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/events/7"));
    expect(created()).toEqual({
      title: "Dumpling night",
      description: "",
      topics: [],
      location: "Morewood kitchen",
      start_datetime: "2027-01-14T23:00:00.000Z",
      end_datetime: "2027-01-15T00:30:00.000Z",
      is_all_day: false,
      event_timezone: "America/New_York",
      guest_list: false,
      spots: null,
      signup_closes: null,
      questions: null,
      signup_url: null,
      is_listed: true,
    });
  });

  it("is at the time on campus for someone who is home in another timezone", async () => {
    process.env.TZ = "America/Boise";
    await open("Drag Thursday");
    expect(screen.getByTestId("block")).toHaveTextContent("Thu Jan 14 2027 18:00");
    openLine("When");
    expect(field("Start time")).toHaveValue("18:00");
    expect(screen.getByText("Pittsburgh time")).toBeInTheDocument();
  });

  it("moves when another time is drawn, and keeps what is written", async () => {
    await open("Drag Thursday");
    type("Event name", "Dumpling night");
    await act(async () => click("Drag Friday"));
    expect(field("Event name")).toHaveValue("Dumpling night");
    expect(screen.getByTestId("block")).toHaveTextContent("Dumpling night Fri Jan 15 2027 20:00");
    expect(
      screen.getByRole("button", { name: "When: Friday, January 15, 8 - 9 PM" }),
    ).toBeVisible();
  });

  it("is filled in from its poster", async () => {
    vi.mocked(toJpeg).mockResolvedValue(new Blob());
    vi.mocked(toPoster).mockResolvedValue(PICTURE);
    vi.mocked(scanFlyer).mockResolvedValue({ ...flyer, weekly: true });
    await open("Drag Thursday");
    await scan();
    expect(
      await screen.findByText("Filled in from your poster. Check the details below."),
    ).toBeInTheDocument();
    expect(field("Event name")).toHaveValue("Origami Night");
    expect(screen.getByRole("button", { name: "Location: DH 1212" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "When: Friday, January 22, 6:30 - 8 PM" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Repeats: Every Friday until Apr 30" }),
    ).toBeInTheDocument();
    // Also what kind of event it is, which the host can change.
    click(flyer.description);
    expect(screen.getByRole("button", { name: "Free food", pressed: true })).toBeInTheDocument();
    click("Free food");
    click("Arts");
    click("Publish");
    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(created()).toMatchObject({ topics: ["Arts"] });
  });

  it("keeps what the poster does not say, and names it", async () => {
    vi.mocked(toJpeg).mockResolvedValue(new Blob());
    vi.mocked(toPoster).mockResolvedValue(PICTURE);
    vi.mocked(scanFlyer).mockResolvedValue({
      ...flyer,
      start_time: "",
      end_time: "",
      location: "",
    });
    await open("Drag Thursday");
    write("Location", "Morewood");
    await scan();
    expect(
      await screen.findByText("Couldn't find a time or location on the poster. Add it below."),
    ).toBeInTheDocument();
    expect(field("Location")).toHaveValue("Morewood");
    expect(
      screen.getByRole("button", { name: "When: Friday, January 22, 6 - 7:30 PM" }),
    ).toBeVisible();
  });

  it("is published with my own poster, also when it cannot be read", async () => {
    vi.mocked(toJpeg).mockResolvedValue(new Blob());
    vi.mocked(toPoster).mockResolvedValue(PICTURE);
    vi.mocked(scanFlyer).mockRejectedValue(refuse(503));
    await open("Drag Thursday");
    await scan();
    expect(
      await screen.findByText("Couldn't read the poster. Add the details below."),
    ).toBeInTheDocument();
    expect(document.querySelector(".poster-picture")).toHaveAttribute("src", PICTURE);
    type("Event name", "GBM");
    click("Publish");
    await waitFor(() => expect(savePicture).toHaveBeenCalledWith(7, PICTURE));
  });

  it("is not changed by a poster once it has a name, and lets go of the poster", async () => {
    vi.mocked(toJpeg).mockResolvedValue(new Blob());
    vi.mocked(toPoster).mockResolvedValue(PICTURE);
    await open("Drag Thursday");
    type("Event name", "GBM");
    await scan();
    await waitFor(() => expect(document.querySelector(".poster-picture")).toBeVisible());
    expect(scanFlyer).not.toHaveBeenCalled();
    click("Remove poster");
    expect(document.querySelector(".poster-picture")).toBeNull();
    click("Publish");
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(savePicture).not.toHaveBeenCalled();
  });

  it("fills in nothing once its form is gone", async () => {
    vi.mocked(toJpeg).mockResolvedValue(new Blob());
    vi.mocked(toPoster).mockResolvedValue(PICTURE);
    let answer: (found: typeof flyer) => void = () => {};
    vi.mocked(scanFlyer).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await open("Drag Thursday");
    await scan();
    await waitFor(() => expect(document.querySelector(".poster-picture")).toBeVisible());
    click("Close");
    click("Discard");
    // It closes a moment after.
    await waitFor(() => expect(window.location.search).not.toContain("draft"));
    await waitFor(() => expect(screen.queryByLabelText("Event name")).not.toBeInTheDocument());
    vi.mocked(fetchEvent).mockResolvedValue(gbm);
    await act(async () => click("Edit GBM"));
    await screen.findByRole("button", { name: "Save" });
    await act(async () => answer(flyer));
    expect(field("Event name")).toHaveValue("GBM");
  });

  it("is still there after signing in again, or a reload", async () => {
    await open("Drag Thursday");
    type("Event name", "Dumpling night");
    cleanup();
    render(
      <Providers>
        <Router />
        <Page />
      </Providers>,
    );
    expect(await screen.findByLabelText("Event name")).toHaveValue("Dumpling night");
    click("Publish");
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    expect(sessionStorage).toHaveLength(0);
  });

  it("leaves the calendar where it is while a year is typed", async () => {
    await open("Drag Thursday");
    openLine("When");
    type("Date", "0002-02-11");
    expect(screen.getByLabelText("Date")).toHaveValue("0002-02-11");
    type("Date", "2028-02-11");
    expect(screen.getByRole("button", { name: /February 11, 2028/ })).toBeInTheDocument();
  });

  it("asks before it is closed with the Escape key", async () => {
    await open("Drag Thursday");
    type("Event name", "Dumpling night");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(await screen.findByRole("dialog", { name: "Discard event?" })).toBeInTheDocument();
  });

  it("says that a file is not a picture", async () => {
    vi.mocked(toJpeg).mockRejectedValue(new Error("no"));
    await open("Drag Thursday");
    await scan();
    expect(await screen.findByText(/Couldn't open this file/)).toBeInTheDocument();
    expect(scanFlyer).not.toHaveBeenCalled();
  });

  it("is for a club I run, every week, with a sign-up", async () => {
    vi.mocked(getMyCategories).mockResolvedValue([meetings, social]);
    await open("Drag Thursday");
    await screen.findByRole("button", { name: "Host: ScottyLabs" });
    type("Category", "6");
    type("Event name", "GBM");
    click("Repeat weekly");
    openLine("Who can come");
    click("Sign up here");
    expect(screen.getByText(/You'll see guests' names and emails/)).toBeInTheDocument();
    click("Publish");

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/events/7?day=2027-01-14"));
    expect(created()).toMatchObject({
      org_id: "2",
      category_id: 6,
      guest_list: true,
      repeats: { frequency: "WEEKLY", by_day: ["TH"] },
    });
  });

  it("has the host it was started for", async () => {
    vi.mocked(getMyCategories).mockResolvedValue([meetings, social]);
    await open("Host for Social");
    expect(await screen.findByLabelText("Category")).toHaveDisplayValue("Social");
    expect(screen.getByRole("button", { name: "Host: ScottyLabs" })).toBeInTheDocument();
  });

  it("starts with the one club that the person runs, and keeps another choice", async () => {
    const course = { ...meetings, id: 7, org_id: "3", organization_name: "15-122 Imperative" };
    vi.mocked(getMyCategories).mockResolvedValue([meetings, course]);
    await open("Host");
    await screen.findByRole("button", { name: "Host: ScottyLabs" });
    await pick(/^Host:/, "You");
    click("Drag Friday");
    expect(screen.getByRole("button", { name: "Host: You" })).toBeInTheDocument();
  });

  it("starts with the club for which the person hosted last, and does not guess before that", async () => {
    const other = { ...meetings, id: 7, org_id: "3", organization_name: "Origami Club" };
    vi.mocked(getMyCategories).mockResolvedValue([meetings, other]);
    await open("Host");
    click("Host: You");
    expect(await screen.findByRole("menuitem", { name: /Origami Club$/ })).toBeInTheDocument();
    cleanup();
    forgetAll();
    sessionStorage.clear();
    vi.mocked(getMyCategories).mockResolvedValue([meetings, { ...other, is_last: true }]);
    await open("Host");
    expect(await screen.findByRole("button", { name: "Host: Origami Club" })).toBeInTheDocument();
  });

  it("can get another host while nobody goes", async () => {
    vi.mocked(getMyCategories).mockResolvedValue([meetings]);
    await edit({ org_id: "8", org: "Amy Lin", org_type: "PERSON", can_move: true });
    await pick(/^Host:/, /ScottyLabs$/);
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).toEqual({ org_id: "2", category_id: 5 });
  });

  it("can be given back to the person who hosts it", async () => {
    await edit({ can_move: true });
    await pick(/^Host:/, /You$/);
    expect(screen.getByRole("button", { name: "Host: You" })).toBeInTheDocument();
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).toEqual({ org_id: null });
  });

  it("is another one again, with the same poster, in the first week to come", async () => {
    const picture = "1/1b3a2f-x";
    vi.mocked(fetchEvent).mockResolvedValue({
      ...gbm,
      start_datetime: "2026-11-19T23:00:00.000Z",
      end_datetime: "2026-11-20T00:00:00.000Z",
      recurrence_rule: { ...onThursdays, until: "2026-12-04T04:59:59.000Z" },
      guest_list: true,
      spots: 20,
      signup_closes: "2026-11-18T22:00:00.000Z",
      picture,
    });
    await open("Use GBM again");
    fireEvent.click(await screen.findByRole("button", { name: "Publish" }));
    await waitFor(() => expect(savePicture).toHaveBeenCalledWith(7, picture));
    expect(updateEvent).not.toHaveBeenCalled();
    // On its last date it is a series of one.
    expect(fetchEvent).toHaveBeenCalledWith(1);
    const [first, again] = [new Date("2026-11-19T23:00:00Z"), new Date(created().start_datetime)];
    expect(again.getTime()).toBeGreaterThan(Date.now());
    const weeks = (again.getTime() - first.getTime()) / (7 * 24 * 3600_000);
    expect(Number.isInteger(weeks)).toBe(true);
    const later = (time: string) =>
      new Date(Date.parse(time) + weeks * 7 * 24 * 3600_000).toISOString();
    expect(created()).toMatchObject({
      title: "GBM",
      org_id: "2",
      category_id: 5,
      guest_list: true,
      spots: 20,
      signup_closes: later("2026-11-18T22:00:00.000Z"),
      repeats: { until: later("2026-12-04T04:59:59.000Z") },
    });
  });

  it("is held again by the second host, for someone who only runs that one", async () => {
    const cohost = { id: 3, name: "Origami Club", agreed: true };
    const folding = { ...meetings, id: 7, org_id: "3", organization_name: "Origami Club" };
    vi.mocked(getMyCategories).mockResolvedValue([folding]);
    vi.mocked(fetchEvent).mockResolvedValue({ ...gbm, cohost });
    await open("Use GBM again");
    fireEvent.click(await screen.findByRole("button", { name: "Publish" }));
    await waitFor(() => expect(askHost).toHaveBeenCalledWith(7, { org_id: 2 }));
    expect(created()).toMatchObject({ org_id: "3", category_id: 7 });
  });

  it.each([
    [48, true, "Published. 48 followers see it on their calendar."],
    [0, true, "Published. People can find it under Events."],
    [48, false, "Published. Share the link with your guests."],
  ])("says who has it once it is published: %i, %s", async (followers, isListed, text) => {
    vi.mocked(createEvent).mockResolvedValue({ event_id: 7, key: null, followers });
    await open("Host for Social");
    type("Event name", "GBM");
    if (!isListed) {
      openLine("Who can come");
      await onlyWithLink();
      expect(screen.getByText(/You can list it later, and the link stays the same/)).toBeVisible();
    }
    click("Publish");
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("does not begin with the errors of the one before it", async () => {
    await open("Host");
    click("Publish");
    expect(screen.getByText("Enter an event name.")).toBeInTheDocument();
    click("Host for Social");
    expect(screen.queryByText("Enter an event name.")).not.toBeInTheDocument();
  });

  it("is with another host, who is asked once it is there", async () => {
    await open("Drag Thursday");
    type("Event name", "Gala");
    await pick(/^Host:/, "Add co-host");
    type("Club, course or Andrew ID", "kgb");
    fireEvent.click(await screen.findByRole("button", { name: /KGB$/ }));
    expect(askHost).not.toHaveBeenCalled();
    click("Publish");
    await waitFor(() => expect(askHost).toHaveBeenCalledWith(7, { org_id: 4 }));
  });

  it("goes past midnight", async () => {
    await open("Drag Thursday");
    type("Event name", "Movie night");
    openLine("When");
    type("Start time", "22:00");
    type("End time", "01:00");
    expect(
      screen.getByRole("button", { name: "When: Thursday, January 14, 10 PM - 1 AM" }),
    ).toBeInTheDocument();
    click("Publish");
    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(created()).toMatchObject({
      start_datetime: "2027-01-15T03:00:00.000Z",
      end_datetime: "2027-01-15T06:00:00.000Z",
    });
  });

  it("says what is wrong next to each field, until it is put right", async () => {
    await open("Drag Thursday");
    openLine("When");
    type("End time", "17:00");
    write("Location", "x".repeat(201));
    expect(screen.queryByLabelText("End time")).not.toBeInTheDocument();
    click("Publish");

    expect(createEvent).not.toHaveBeenCalled();
    expect(field("Event name")).toHaveFocus();
    expect(field("Event name")).toHaveAccessibleDescription("Enter an event name.");
    expect(field("End time")).toHaveAccessibleDescription("The end must be after the start.");
    expect(field("Location")).toHaveAccessibleDescription("Too long: 201 / 200 characters");
    type("Event name", "GBM");
    expect(screen.queryByText("Enter an event name.")).not.toBeInTheDocument();
  });

  it("has one line open at a time, which Enter and Escape close, with nothing lost", async () => {
    await open("Drag Thursday");
    type("Event name", "Dumplings");
    openLine("Who can come");
    click("Sign up here");
    // A deadline that is not complete yet.
    click("Deadline: None");
    type("Deadline date", "");
    type("Number of spots", "40");
    act(() => field("Number of spots").focus());
    expect(fireEvent.keyDown(field("Number of spots"), { key: "Enter" })).toBe(false);
    expect(createEvent).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Number of spots")).not.toBeInTheDocument();
    expect(who()).toHaveFocus();

    openLine("Location");
    openLine("Who can come");
    expect(screen.queryByLabelText("Location")).not.toBeInTheDocument();
    expect(field("Deadline time")).toHaveValue("17:00");
    fireEvent.keyDown(field("Number of spots"), { key: "Escape" });
    expect(screen.queryByLabelText("Number of spots")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not let a custom repeat leave out its own first date", async () => {
    await open("Drag Thursday");
    type("Event name", "GBM");
    click("Repeat weekly");
    openLine("Repeats");
    type("Repeats", "custom");
    click("Tuesday");
    click("Thursday");
    click("Publish");
    expect(screen.getByRole("alert")).toHaveTextContent("This event starts on a Thursday");
    expect(createEvent).not.toHaveBeenCalled();
  });

  it("says what is on campus at that time", async () => {
    const polo: Session = {
      event_id: 3,
      day: "2027-01-14",
      title: "Water Polo",
      start: at(14, 19).toISOString(),
      end: at(14, 20).toISOString(),
      all_day: false,
      timezone: "America/New_York",
      location: "",
      host_id: 4,
      host: "Water Polo Club",
      kind: "event",
      repeats: null,
      going: false,
      every: false,
    };
    const mine = { ...polo, event_id: 9, title: "Dance practice", going: true };
    vi.mocked(fetchSessions).mockResolvedValue([polo, mine]);
    await open("Drag Thursday");
    expect(await screen.findByText("Same time as Water Polo")).toBeInTheDocument();
    expect(screen.getByText("Overlaps Dance practice")).toHaveClass("text-now");
    await act(async () => click("Drag Friday"));
    expect(screen.getByText("No other events on campus at this time")).toBeInTheDocument();
  });

  it.each([
    [500, "Couldn't publish the event. Try again."],
    [409, "An event with this name, time and location already exists."],
  ])("keeps what was written when the API answers %i", async (status, message) => {
    vi.mocked(createEvent).mockRejectedValue(
      refuse(status, status === 409 ? "This event already exists" : "No"),
    );
    await open("Drag Thursday");
    type("Event name", "GBM");
    click("Publish");
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(field("Event name")).toHaveValue("GBM");
    expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
  });
});

describe("leaving", () => {
  const opened = () => new URLSearchParams(window.location.search).get("open");

  it("closes at once when nothing is written any more, and keeps none of it", async () => {
    await open("Host");
    type("Event name", "Surprise party");
    type("Event name", "");
    click("Close");
    await waitFor(() => expect(opened()).toBeNull());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(sessionStorage).toHaveLength(0));
  });

  it.each([
    ["it is closed", () => click("Close"), null],
    ["something else is opened", () => fireEvent.click(screen.getByText("Another club")), "club-9"],
    ["the browser goes back", () => act(() => window.history.back()), null],
  ])("asks before what was written is lost when %s", async (_, go, then) => {
    await open("Host");
    type("Event name", "GBM");
    go();
    fireEvent.click(await screen.findByRole("button", { name: "Keep editing" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(opened()).toBe("draft"));
    // The panel comes back with the address, a moment later.
    await waitFor(() => expect(field("Event name")).toHaveValue("GBM"));

    go();
    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(opened()).toBe(then));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // The address changes just before the page does.
    await waitFor(() => expect(screen.queryByLabelText("Event name")).not.toBeInTheDocument());
    await act(async () => click("Host"));
    expect(await screen.findByLabelText("Event name")).toHaveValue("");
  });
});

describe("an event that is there", () => {
  it("changes only what was changed", async () => {
    await edit({ end_datetime: "2027-01-16T00:00:00.000Z" });
    type("Event name", "Hackathon");
    click("Save");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/events/1"));
    // Someone else can have changed the rest meanwhile.
    // The poster that people know it by stays.
    expect(updated()).toEqual({ title: "Hackathon", poster: expect.any(Number) as number });
  });

  it("sends how it repeats only when that was changed", async () => {
    // One date that was moved from a Tuesday to a Thursday.
    await edit({ recurrence_rule: { ...weekly, by_day: ["TU"] } });
    openLine("When");
    type("Start time", "19:00");
    click("Save");
    // Not until when, because the dates after that can be another series.
    expect(await screen.findByText("Every Tuesday, 7 PM")).toBeInTheDocument();
    await saveFor(/^This and all later dates/);
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).not.toHaveProperty("repeats");
    cleanup();
    vi.mocked(updateEvent).mockClear();
    await edit({ recurrence_rule: onThursdays });
    openLine("Repeats");
    type("Repeats", "biweekly");
    await saveLater();
    expect(updated().repeats).toEqual({ ...weekly, interval: 2 });
  });

  it("moves the days that it is on", async () => {
    await edit({ recurrence_rule: onThursdays });
    openLine("When");
    type("Date", "2027-01-15");
    expect(
      screen.getByRole("button", { name: "Repeats: Every Friday until Apr 30" }),
    ).toBeInTheDocument();
    await saveLater();
    // The API moves the pattern along.
    expect(updated()).not.toHaveProperty("repeats");
  });

  it("keeps a meeting without an end going when its time changes", async () => {
    await edit({ recurrence_rule: { ...onThursdays, until: null } });
    expect(screen.getByRole("button", { name: "Repeats: Every Thursday" })).toBeInTheDocument();
    openLine("When");
    type("Start time", "19:00");
    await saveLater();
    expect(updated()).not.toHaveProperty("repeats");
  });

  it("says what a change does to an event from elsewhere", async () => {
    await edit({ source_url: "https://tartanconnect.cmu.edu/rsvp?id=1" });
    expect(
      screen.getByText(/comes from TartanConnect.*stop updating from there/),
    ).toBeInTheDocument();
  });

  it("stops repeating", async () => {
    await edit({ recurrence_rule: onThursdays });
    openLine("Repeats");
    type("Repeats", "none");
    expect(screen.getByText("Later dates will be removed.")).toBeInTheDocument();
    await saveLater();
    expect(updated().repeats).toBeNull();
  });

  it("leaves alone a repeat it cannot show", async () => {
    await edit({ recurrence_rule: { ...weekly, frequency: "MONTHLY", by_day: ["1TH", "3TH"] } });
    expect(screen.queryByRole("button", { name: /repeat/i })).not.toBeInTheDocument();
    openLine("When");
    type("Start time", "19:00");
    await saveLater();
    expect(updated()).not.toHaveProperty("repeats");
  });

  it("does not get sign-ups once people go", async () => {
    vi.mocked(updateEvent).mockRejectedValue(refuse(409));
    await edit();
    openLine("Who can come");
    click("Sign up here");
    click("Save");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /can't add sign-ups once people are going/,
    );
  });
});

describe("one date of a series", () => {
  const told = { tells: { date: 40, later: 40 } };
  const LATER = { from: "2027-01-14", only: false };
  const dialog = async (name: string) => within(await screen.findByRole("dialog", { name }));
  const choices = async () =>
    (await dialog("Save changes?"))
      .getAllByRole("radio")
      .map((one) => one.closest("label")!.textContent);
  const say = (message: string) =>
    fireEvent.change(screen.getByRole("textbox", { name: /message/i }), {
      target: { value: message },
    });

  it("is what the form is about, and says so", async () => {
    await edit({ recurrence_rule: onThursdays });
    expect(fetchEvent).toHaveBeenCalledWith(1, "2027-01-14");
    expect(screen.getByText("You're editing this date")).toBeInTheDocument();
    cleanup();
    await edit();
    expect(screen.queryByText(/You're editing/)).not.toBeInTheDocument();
  });

  it("changes alone, with a message to those who go", async () => {
    await edit({ recurrence_rule: onThursdays, ...told });
    openLine("When");
    type("Start time", "20:00");
    click("Save");
    expect(await choices()).toEqual([
      "Only Thursday, January 148 PM instead of 6 PM",
      "This and all later datesThursdays at 8 PM",
    ]);
    expect(updateEvent).not.toHaveBeenCalled();
    expect(
      screen.getByLabelText("40 people will see this in CMU Cal. Add a message:"),
    ).toBeInTheDocument();
    say("The kitchen opens later. ");
    await saveFor(/^Only Thursday/);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/events/1?day=2027-01-14"));
    expect(updated()).toEqual({
      start_datetime: "2027-01-15T01:00:00.000Z",
      end_datetime: "2027-01-15T02:00:00.000Z",
      dates: { from: "2027-01-14", only: true },
      message: "The kitchen opens later.",
    });
  });

  it("changes with all later ones, which are another event from then on", async () => {
    vi.mocked(updateEvent).mockResolvedValue({ ...gbm, id: 8 });
    await edit({ recurrence_rule: onThursdays });
    type("Event name", "Hackathon");
    write("Location", "Rangos");
    click("Save");
    expect(await choices()).toEqual([
      "Only Thursday, January 14Rangos instead of DH 1212, Renamed to Hackathon",
      "This and all later datesRangos instead of DH 1212, Renamed to Hackathon",
    ]);
    // Nobody goes, so there is nobody to tell.
    expect(screen.queryByRole("textbox", { name: /message/i })).not.toBeInTheDocument();
    await saveFor(/^This and all later/);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/events/8?day=2027-01-14"));
    expect(updated()).toMatchObject({ title: "Hackathon", location: "Rangos", dates: LATER });
  });

  it("says how many hear of the choice", async () => {
    await edit({ recurrence_rule: onThursdays, tells: { date: 1, later: 12 } });
    write("Location", "Rangos");
    click("Save");
    await choices();
    expect(
      screen.getByLabelText("1 person will see this in CMU Cal. Add a message:"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /^This and all later/ }));
    expect(
      screen.getByLabelText("12 people will see this in CMU Cal. Add a message:"),
    ).toBeInTheDocument();
  });

  it("does not ask for a message when nobody hears of the change", async () => {
    await edit({ recurrence_rule: onThursdays, ...told });
    write("Description", "Bring a friend");
    click("Save");
    expect((await choices())[0]).toBe("Only Thursday, January 14New description");
    expect(screen.queryByRole("textbox", { name: /message/i })).not.toBeInTheDocument();
  });

  it("cannot have a repeat or sign-up of its own", async () => {
    await edit({ recurrence_rule: onThursdays });
    write("Location", "Rangos");
    openLine("Who can come");
    await onlyWithLink();
    click("Save");
    await choices();
    expect(screen.getByRole("radio", { name: /^Only Thursday/ })).toBeDisabled();
    await saveFor(/^This and all later/);
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).toEqual({ location: "Rangos", is_listed: false, dates: LATER });
  });

  it("keeps the form when I change my mind, or when it fails", async () => {
    vi.mocked(updateEvent).mockRejectedValue(refuse(409, "The event is already on that day"));
    await edit({ recurrence_rule: onThursdays });
    write("Location", "Rangos");
    click("Save");
    fireEvent.click((await dialog("Save changes?")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(updateEvent).not.toHaveBeenCalled();
    click("Save");
    await saveFor(/^Only Thursday/);
    expect(await screen.findByRole("alert")).toHaveTextContent(/already has a date on that day/);
    expect(field("Location")).toHaveValue("Rangos");
  });

  it("is asked about for an event with one date only when people hear of it", async () => {
    await edit(told);
    openLine("When");
    type("Date", "2027-01-15");
    click("Save");
    const shown = await dialog("Save changes?");
    expect(shown.getByText("Fri, Jan 15 instead of Thu, Jan 14")).toBeInTheDocument();
    say("Sorry");
    fireEvent.click(shown.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).toMatchObject({ message: "Sorry" });
    expect(updated()).not.toHaveProperty("dates");
  });

  it.each<[string, Partial<EventType>, () => void]>([
    ["nobody goes", {}, () => write("Location", "Rangos")],
    ["it only has another name", told, () => type("Event name", "Hackathon")],
  ])("is not asked about when %s", async (_, more, change) => {
    await edit(more);
    change();
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).not.toHaveProperty("message");
  });
});

describe("who can come", () => {
  const signUp = {
    guest_list: true,
    spots: 40,
    // 5 PM on the day before.
    signup_closes: "2027-01-13T22:00:00.000Z",
    signup_url: null,
    is_listed: true,
  };

  it("is one line, closed, that says what is set", async () => {
    await open("Drag Thursday");
    expect(who()).toHaveTextContent("Anyone can come");
    expect(who()).toHaveAttribute("aria-expanded", "false");

    openLine("Who can come");
    click("Sign up here");
    expect(who()).toHaveTextContent(/^Sign-up required$/);
    type("Number of spots", "1");
    expect(who()).toHaveTextContent(/^Sign-up required, 1 spot$/);
    type("Number of spots", "40");
    expect(who()).toHaveTextContent(/^Sign-up required, 40 spots$/);
    await onlyWithLink();
    expect(who()).toHaveTextContent(/^Sign-up required, 40 spots, link only$/);
    click("Sign up on another site");
    expect(who()).toHaveTextContent(/^Sign up on another site, link only$/);
  });

  it("can be a number of spots until a deadline", async () => {
    await open("Drag Thursday");
    type("Event name", "Dumplings");
    openLine("Who can come");
    click("Sign up here");
    type("Number of spots", "40");
    click("Deadline: None");
    // The day before at 5 PM, unless that has passed.
    expect(field("Deadline date")).toHaveValue("2027-01-13");
    expect(field("Deadline time")).toHaveValue("17:00");
    click("Publish");
    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(created()).toMatchObject(signUp);
  });

  it("can be asked something when they sign up", async () => {
    await open("Drag Thursday");
    type("Event name", "Dumplings");
    openLine("Who can come");
    click("Sign up here");
    click("Add a question");
    type("Question 1", " Dietary needs? ");
    // Without choices people write what they want.
    expect(screen.getByRole("button", { name: "Optional" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    type("Add a choice", "Vegan");
    fireEvent.keyDown(field("Add a choice"), { key: "Enter" });
    type("Add a choice", "vegan");
    fireEvent.blur(field("Add a choice"));
    type("Add a choice", "None");
    fireEvent.blur(field("Add a choice"));
    expect(screen.getByRole("button", { name: "One answer" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    click("Several answers");
    // An empty one is not saved, but one with choices needs a text.
    click("Add a question");
    const choices = screen.getAllByLabelText("Add a choice");
    fireEvent.change(choices[1]!, { target: { value: "S" } });
    fireEvent.blur(choices[1]!);
    click("Publish");
    expect(field("Question 2")).toHaveAccessibleDescription(
      "Enter a question, or remove its choices.",
    );
    expect(createEvent).not.toHaveBeenCalled();
    click("Remove S");
    expect(who()).toHaveTextContent(/^Sign-up required, 1 question$/);
    click("Publish");
    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(created().questions).toEqual([
      {
        id: expect.any(String) as string,
        text: "Dietary needs?",
        choices: ["Vegan", "None"],
        several: true,
        required: false,
      },
    ]);
  });

  it("keeps the answers to a question that gets another text", async () => {
    const food = { id: "food", text: "Fod?", choices: null, required: false };
    await edit({ guest_list: true, questions: [food] });
    openLine("Who can come");
    type("Question 1", "");
    expect(screen.getByText(/are deleted/)).toBeInTheDocument();
    type("Question 1", "Food?");
    expect(screen.queryByText(/are deleted/)).not.toBeInTheDocument();
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).toEqual({ questions: [{ ...food, text: "Food?" }] });
  });

  it("closes when it starts, if the day before is over", async () => {
    vi.setSystemTime(at(13, 18));
    await open("Drag Thursday");
    openLine("Who can come");
    click("Sign up here");
    click("Deadline: None");
    expect(field("Deadline date")).toHaveValue("2027-01-14");
    expect(field("Deadline time")).toHaveValue("18:00");
    click("Remove deadline");
    expect(screen.queryByLabelText("Deadline date")).not.toBeInTheDocument();
  });

  it("can be only people with the link", async () => {
    await open("Drag Thursday");
    type("Event name", "Dumplings");
    expect(screen.getByText("Anyone can see this event and your name.")).toBeInTheDocument();
    openLine("Who can come");
    await onlyWithLink();
    expect(
      screen.getByText(/^Only people with the link can see this event and/),
    ).toBeInTheDocument();
    click("Publish");
    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(created()).toMatchObject({ guest_list: false, is_listed: false });
  });

  it("can sign up on another site, also without https", async () => {
    await open("Drag Thursday");
    type("Event name", "Dumplings");
    openLine("Who can come");
    click("Sign up on another site");
    type("Link to sign up", " forms.gle/abc ");
    click("Publish");
    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(created()).toMatchObject({
      guest_list: false,
      spots: null,
      signup_closes: null,
      signup_url: "https://forms.gle/abc",
    });
  });

  it.each(["0", "4.5"])("does not take %s spots", async (spots) => {
    await open("Drag Thursday");
    type("Event name", "Dumplings");
    openLine("Who can come");
    click("Sign up here");
    type("Number of spots", spots);
    expect(screen.queryByText(/Enter a number/)).not.toBeInTheDocument();
    // It opens to say what is wrong.
    openLine("Who can come");
    click("Publish");
    expect(field("Number of spots")).toHaveFocus();
    expect(field("Number of spots")).toHaveAccessibleDescription("Enter a number from 1 to 2000.");
    expect(createEvent).not.toHaveBeenCalled();
    type("Number of spots", "40");
    expect(field("Number of spots")).not.toHaveAttribute("aria-invalid");
  });

  it.each(["javascript:alert(1)", "forms"])("does not take %j as a link", async (link) => {
    await open("Drag Thursday");
    type("Event name", "Dumplings");
    openLine("Who can come");
    click("Sign up on another site");
    type("Link to sign up", link);
    click("Publish");
    expect(field("Link to sign up")).toHaveAccessibleDescription("Enter a link to sign up.");
    // What is not chosen is not checked.
    click("Anyone can come");
    click("Publish");
    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(created().signup_url).toBeNull();
  });

  it.each([
    ["", "Enter a date and time for the deadline."],
    ["2027-01-15", "The deadline must be before the event starts."],
    ["2025-01-15", "The deadline must be within a year of the event."],
  ])("does not take the deadline %j", async (day, message) => {
    await open("Drag Thursday");
    type("Event name", "Dumplings");
    openLine("Who can come");
    click("Sign up here");
    click("Deadline: None");
    type("Deadline date", day);
    expect(field("Deadline date")).toHaveValue(day);
    expect(field("Deadline time")).toHaveValue("17:00");
    click("Publish");
    expect(field("Deadline date")).toHaveAccessibleDescription(message);
    expect(createEvent).not.toHaveBeenCalled();
  });

  it("says the deadline of a weekly event as days before each date", async () => {
    await edit({ ...signUp, recurrence_rule: onThursdays });
    openLine("Who can come");
    expect(field("Days before each date")).toHaveValue("1");
    type("Days before each date", "");
    expect(field("Days before each date")).toHaveValue("");
    type("Days before each date", "3");
    expect(screen.queryByLabelText("Deadline date")).not.toBeInTheDocument();
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    // It is the same for every date, so nothing is asked. The API works it out from this one.
    expect(updated()).toEqual({
      signup_closes: "2027-01-11T22:00:00.000Z",
      dates: { from: "2027-01-14", only: false },
    });
  });

  it("moves the deadline along with the event", async () => {
    await edit(signUp);
    expect(who()).toHaveTextContent("Sign-up required, 40 spots");
    openLine("When");
    // While a date is typed it is empty.
    type("Date", "");
    type("Date", "2027-01-16");
    type("Start time", "20:00");
    openLine("Who can come");
    expect(field("Deadline date")).toHaveValue("2027-01-15");
    expect(field("Deadline time")).toHaveValue("19:00");
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).toMatchObject({
      start_datetime: "2027-01-17T01:00:00.000Z",
      end_datetime: "2027-01-17T02:00:00.000Z",
      signup_closes: "2027-01-16T00:00:00.000Z",
    });
  });

  it("keeps the same hour when the clocks change in between", async () => {
    await edit(signUp);
    openLine("When");
    // Summer time starts on that day, after 5 PM on the day before.
    type("Date", "2027-03-14");
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated().signup_closes).toBe("2027-03-13T22:00:00.000Z");
  });

  it("keeps the deadline when the event becomes all day", async () => {
    await edit(signUp);
    openLine("When");
    click("All day");
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).toMatchObject({ is_all_day: true });
    expect(updated()).not.toHaveProperty("signup_closes");
  });

  it("ends sign-ups together with their spots and deadline, and says what is lost", async () => {
    await edit({ ...signUp, spots: null, signup_closes: null });
    openLine("Who can come");
    expect(screen.queryByText(/lose the guest list/)).not.toBeInTheDocument();
    click("Anyone can come");
    expect(
      screen.getByText(/no longer see who signed up. You can't turn sign-ups back on/),
    ).toBeInTheDocument();
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    // Also what was not there when it was opened, because the API refuses to keep it.
    expect(updated()).toEqual({
      guest_list: false,
      spots: null,
      signup_closes: null,
      questions: null,
    });
  });

  it("goes from another site to here", async () => {
    await edit({ signup_url: "https://forms.gle/abc" });
    expect(who()).toHaveTextContent("Sign up on another site");
    openLine("Who can come");
    expect(field("Link to sign up")).toHaveValue("https://forms.gle/abc");
    click("Sign up here");
    click("Save");
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).toEqual({ guest_list: true, signup_url: null });
  });
});

it("can ask people when they are free, in place of a time", async () => {
  vi.mocked(createPlan).mockResolvedValue({ token: "abc" });
  await open("Host");
  type("Event name", "15-440 project");
  openLine("When");
  click("Find a time with others");
  expect(screen.getByTestId("block")).toBeEmptyDOMElement();
  type("First day", "2027-01-19");
  type("Last day", "2027-02-19");
  click("Create link");
  expect(screen.getByRole("alert")).toHaveTextContent("Choose 14 days at most.");
  type("Last day", "2027-01-23");
  type("Length", "90");
  click("Create link");

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/events/find/abc"));
  expect(createPlan).toHaveBeenCalledWith({
    title: "15-440 project",
    description: "",
    location: "",
    event_timezone: "America/New_York",
    minutes: 90,
    repeats: null,
    first_day: "2027-01-19",
    last_day: "2027-01-23",
    day_start: 9 * 60,
    day_end: 22 * 60,
  });
  expect(createEvent).not.toHaveBeenCalled();
});

it("repeats in the same way while its time is still to be found", async () => {
  vi.mocked(createPlan).mockResolvedValue({ token: "abc" });
  await open("Drag Thursday");
  type("Event name", "Rehearsal");
  click("Repeat weekly");
  openLine("Repeats");
  type("End date", "2027-04-16");
  openLine("When");
  click("Find a time with others");
  type("First day", "2027-01-18");
  type("Last day", "2027-01-22");

  // The day comes with the time, so nothing asks for it.
  click("Repeats: Every week until Apr 16");
  expect(field("Repeats")).toHaveDisplayValue("Every week on the day you choose");
  type("Repeats", "custom");
  type("Interval", "2");
  expect(screen.queryByRole("group", { name: "Days" })).toBeNull();
  type("End date", "2027-01-20");
  click("Create link");
  expect(screen.getByRole("alert")).toHaveTextContent("The end date must be after the last day.");
  type("End date", "2027-04-16");
  openLine("When");
  click("Pick a time instead");
  expect(
    screen.getByRole("button", { name: "Repeats: Every two weeks on Thursday until Apr 16" }),
  ).toBeVisible();
  click("Find a time with others");
  click("Create link");
  await waitFor(() => expect(createPlan).toHaveBeenCalled());
  expect(vi.mocked(createPlan).mock.lastCall![0]).toMatchObject({
    repeats: { frequency: "WEEKLY", interval: 2, count: null, until: "2027-04-17T03:59:59.000Z" },
  });
});

describe("when followers are free", () => {
  const everyoneBut = (busy: number) => ({
    host: 2,
    start: "2027-01-10",
    followers: 50,
    busy: Array.from({ length: 7 }, () => new Array<number>(96).fill(busy)),
    free: Array.from({ length: 7 }, () => new Array<number>(96).fill(50 - busy)),
  });

  it("is said to someone who hosts for a club, with better times to choose", async () => {
    vi.mocked(getFreeTimes).mockResolvedValue(everyoneBut(12));
    await open("Host for Social");
    expect(await screen.findByText("About 38 of 50 followers are free")).toBeInTheDocument();
    expect(getFreeTimes).toHaveBeenCalledWith(2, "2027-01-10", 60);
    openLine("When");
    expect(button(/, 6 PM, 38 free$/)).toHaveLength(3);

    click("Thu, Jan 14, 6 PM, 38 free");
    expect(screen.getByTestId("block")).toHaveTextContent("Thu Jan 14 2027 18:00");
    expect(screen.getByRole("button", { name: "Thu, Jan 14, 6 PM, 38 free" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("is not asked for my own event, and not shown when it cannot be said", async () => {
    await open("Drag Thursday");
    await act(async () => new Promise((resolve) => setTimeout(resolve, 250)));
    expect(getFreeTimes).not.toHaveBeenCalled();
    click("Host for Social");
    await waitFor(() => expect(getFreeTimes).toHaveBeenCalled());
    expect(screen.queryByText(/followers/)).not.toBeInTheDocument();
  });
});
