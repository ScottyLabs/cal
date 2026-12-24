import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ClubManager from "../app/manager/ClubManager";
import { useDraft } from "../context/DraftContext";
import { deleteEvent, readIcalLink } from "../app/utils/api/events";
import {
  bulkCreateAdmins,
  deleteAdmin,
  deleteCategory,
  deleteOrganization,
  getAdminsInOrg,
  getCalendarSources,
  getOrganizationData,
  toggleCalendarSource,
} from "../app/utils/api/organizations";
import type {
  AdminInOrg,
  CalendarSourceType,
  EventOccurrence,
  Org,
  Organization,
} from "../app/utils/types";
import { Providers } from "./test-utils";

vi.mock("../app/utils/api/events");
vi.mock("../app/utils/api/organizations");

const org: Org = { id: 2, name: "Origami Club", type: "CLUB" };
const FEED = "https://calendar.google.com/calendar/ical/origami%40andrew.cmu.edu/public/basic.ics";

let nextId = 1;
const event = (title: string, start: string, more: Partial<EventOccurrence> = {}) => {
  const id = nextId++;
  return {
    id,
    event_id: id,
    title,
    start_datetime: start,
    end_datetime: new Date(Date.parse(start) + 3600_000).toISOString(),
    event_timezone: "America/New_York",
    location: "DH 1212",
    is_all_day: false,
    source_url: null,
    recurrence: "ONETIME",
    org_id: 2,
    category_id: 5,
    ...more,
  } as EventOccurrence;
};
const person = (user_id: number, andrew_id: string, role: string, category_id: number | null) =>
  ({ user_id, andrew_id, role, category_id, org_id: 2 }) as AdminInOrg;
const link = (more: Partial<CalendarSourceType> = {}) =>
  ({
    id: 9,
    url: FEED,
    active: true,
    category_id: 5,
    default_event_type: "CLUB",
    event_count: 3,
    last_sync_status: "ok",
    last_error: null,
    last_fetched_at: "2098-12-20T20:14:00Z",
    ...more,
  }) as CalendarSourceType;

// The signed-in user of vitest.setup is user 1.
const ME = person(1, "me", "admin", null);
const JDOE = person(4, "jdoe", "manager", 5);

const onGone = vi.fn();
const DraftHost = () => <output data-testid="host">{useDraft().writing?.draft.host?.name}</output>;

async function open({
  events = [event("GBM", "2099-01-14T23:00:00Z")],
  people = [ME, JDOE],
  links = [] as CalendarSourceType[],
  categories = [{ id: 5, name: "Meetings" }],
} = {}) {
  vi.mocked(getOrganizationData).mockResolvedValue({
    org_id: 2,
    name: org.name,
    categories,
    events: { Meetings: events },
  } as Organization);
  vi.mocked(getAdminsInOrg).mockResolvedValue(people);
  vi.mocked(getCalendarSources).mockResolvedValue({ calendar_sources: links });
  render(
    <Providers>
      <ClubManager org={org} onGone={onGone} />
      <DraftHost />
    </Providers>,
  );
  await screen.findByRole("heading", { name: "People" });
}

const section = (name: string) => within(screen.getByRole("heading", { name }).closest("section")!);
const choose = async (row: string, item: string) => {
  fireEvent.click(screen.getByRole("button", { name: `Options for ${row}` }));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
  return within(await screen.findByRole("dialog"));
};
const text = (element: HTMLElement) => element.textContent;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("TZ", "America/New_York");
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("leads to the page students see", async () => {
  await open();
  expect(screen.getByRole("link", { name: "View page" })).toHaveAttribute("href", "/clubs/2");
});

describe("events", () => {
  it("shows a weekly event once, with its rhythm and next date, and keeps past ones aside", async () => {
    await open({
      events: [
        event("Social", "2020-02-01T23:00:00Z"),
        event("GBM", "2099-01-28T23:00:00Z"),
        event("GBM", "2099-01-14T23:00:00Z"),
        event("GBM", "2099-01-21T23:00:00Z"),
        event("GBM", "2020-01-07T23:00:00Z"),
      ],
    });
    const events = section("Events");
    expect(events.getAllByRole("listitem").map(text)).toEqual([
      "GBMWednesdays, 6:00 - 7:00 PMNext Wed, Jan 14DH 1212",
    ]);

    fireEvent.click(events.getByRole("button", { name: "Past events" }));
    expect(events.getAllByRole("listitem").map(text)[1]).toBe("SocialSat, Feb 1DH 1212");
  });

  it("removes only the date you pick, or every upcoming one", async () => {
    const dates = ["14", "21", "28"].map((day) => event("GBM", `2099-01-${day}T23:00:00Z`));
    await open({ events: [event("GBM", "2020-01-07T23:00:00Z"), ...dates] });

    let dialog = await choose("GBM", "Remove Wed, Jan 14");
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(vi.mocked(deleteEvent).mock.calls).toEqual([[dates[0]!.event_id]]);

    vi.mocked(deleteEvent).mockClear();
    dialog = await choose("GBM", "Remove all 3 dates");
    expect(dialog.getByText(/All 3 upcoming dates of GBM are deleted/)).toBeInTheDocument();
    expect(deleteEvent).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(vi.mocked(deleteEvent).mock.calls.flat()).toEqual(dates.map((d) => d.event_id)),
    );
  });

  it("says that a linked event comes back unless it is deleted at its source", async () => {
    await open({
      events: [event("GBM", "2099-01-14T23:00:00Z", { source_url: FEED })],
      links: [link()],
    });
    const dialog = await choose("GBM", "Remove");
    expect(dialog.getByText(/the next sync adds it back/)).toBeInTheDocument();
  });

  it("offers both ways to begin when a club has no events", async () => {
    await open({ events: [] });
    const events = section("Events");
    fireEvent.click(events.getByRole("button", { name: "Link calendar" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Import calendar" }));
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(events.getByRole("button", { name: "Add event" }));
    expect(window.location.search).toBe("?open=draft");
    expect(screen.getByTestId("host")).toHaveTextContent("Meetings");
  });

  it("lets someone with one category change only its events", async () => {
    await open({
      events: [
        event("GBM", "2099-01-14T23:00:00Z"),
        event("Workshop", "2099-01-15T23:00:00Z", { category_id: 6 }),
      ],
      people: [person(1, "me", "admin", 5), person(4, "jdoe", "admin", null)],
      categories: [
        { id: 5, name: "Meetings" },
        { id: 6, name: "Workshops" },
      ],
    });
    expect(screen.getByRole("button", { name: "Options for GBM" })).toBeInTheDocument();
    for (const name of ["Options for Workshop", "Options for jdoe", "Add people", "Delete club"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });
});

describe("calendar links", () => {
  it("says when a calendar was read, or why it could not be", async () => {
    await open({
      links: [
        link(),
        link({
          id: 10,
          url: "https://a.edu/a.ics",
          last_sync_status: "error",
          last_error: "This calendar is private.",
        }),
        link({ id: 11, url: "https://a.edu/b.ics", active: false }),
      ],
    });
    expect(section("Calendar links").getAllByRole("listitem").map(text)).toEqual([
      "origami@andrew.cmu.edu3 events, synced Sat, Dec 20, 3:14 PM",
      "a.edu/a.icsThis calendar is private. Last synced Sat, Dec 20, 3:14 PM.",
      "a.edu/b.icsOff. Students do not see its 3 events.",
    ]);
  });

  it("asks before turning a calendar off, and says what students lose", async () => {
    await open({ links: [link()] });
    const dialog = await choose("origami@andrew.cmu.edu", "Turn off");
    expect(dialog.getByText(/Students stop seeing its 3 events/)).toBeInTheDocument();
    expect(toggleCalendarSource).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(toggleCalendarSource).toHaveBeenCalledWith(2, 9));
  });

  it("reads a calendar again when asked, and says why it cannot", async () => {
    vi.mocked(readIcalLink).mockRejectedValue({
      response: { status: 400, data: { error: "That is a secret address." } },
    });
    await open({ links: [link()] });
    fireEvent.click(screen.getByRole("button", { name: "Options for origami@andrew.cmu.edu" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Sync now" }));

    expect(await screen.findByText("That is a secret address.")).toBeInTheDocument();
    expect(readIcalLink).toHaveBeenCalledWith({
      gcal_link: FEED,
      org_id: "2",
      category_id: 5,
      event_type: "CLUB",
    });
  });
});

describe("people", () => {
  const add = async (ids: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Add people" }));
    fireEvent.change(await screen.findByLabelText("Andrew IDs"), { target: { value: ids } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
  };

  it("says what each person can do", async () => {
    await open();
    expect(section("People").getAllByRole("listitem").map(text)).toEqual([
      "me (you)Admin: everything, including people and deleting the club",
      "jdoeManager of Meetings: its events and calendar links",
    ]);
  });

  it("adds several at once and names those who already have access", async () => {
    vi.mocked(bulkCreateAdmins).mockResolvedValue({
      existing_admins: ["jdoe@andrew.cmu.edu"],
      errors: [],
    } as never);
    await open();
    await add("acarnegi, jdoe@andrew.cmu.edu");

    expect(await screen.findByRole("alert")).toHaveTextContent("jdoe already has access.");
    expect(bulkCreateAdmins).toHaveBeenCalledWith(
      "acarnegi@andrew.cmu.edu,jdoe@andrew.cmu.edu",
      "Origami Club",
      "manager",
    );
  });

  it.each([
    ["400 BAD REQUEST", "Nobody was added. Try again."],
    ["403 FORBIDDEN", "You no longer have access to do this. Ask an admin of the club."],
    ["Network Error", "CMU Cal could not be reached. Check your connection, then try again."],
  ])("turns %s into a sentence", async (message, sentence) => {
    vi.mocked(bulkCreateAdmins).mockRejectedValue(new Error(message));
    await open();
    await add("acarnegi");
    expect(await screen.findByRole("alert")).toHaveTextContent(sentence);
  });

  it("asks for an Andrew ID when given something else", async () => {
    await open();
    await add("acarnegi, joe@gmail.com");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "joe@gmail.com is not an Andrew ID. Use the part before @andrew.cmu.edu.",
    );
    expect(bulkCreateAdmins).not.toHaveBeenCalled();
  });

  it("does not let the only admin leave", async () => {
    await open();
    const dialog = await choose("me", "Leave");
    expect(dialog.getByText(/needs at least one admin/)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Leave" })).toBeDisabled();
  });

  it("lets an admin leave when there is another", async () => {
    await open({ people: [ME, person(4, "jdoe", "admin", null)] });
    const dialog = await choose("me", "Leave");
    fireEvent.click(dialog.getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(onGone).toHaveBeenCalled());
    expect(deleteAdmin).toHaveBeenCalledWith(1, 2);
  });
});

it("says that removing a category deletes what is in it and who loses access", async () => {
  await open({
    links: [link({ active: false })],
    categories: [
      { id: 5, name: "Meetings" },
      { id: 6, name: "Workshops" },
    ],
  });
  const dialog = await choose("Meetings", "Remove");
  expect(dialog.getByText(/4 events and 1 calendar link/)).toBeInTheDocument();
  expect(dialog.getByText(/jdoe works only on this category/)).toBeInTheDocument();
  expect(deleteCategory).not.toHaveBeenCalled();
});

it("deletes the club only after its name is typed", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Delete club" }));
  const dialog = within(await screen.findByRole("dialog"));
  const submit = dialog.getByRole("button", { name: "Delete club" });
  expect(submit).toBeDisabled();
  fireEvent.change(dialog.getByLabelText("Type Origami Club to confirm"), {
    target: { value: "Origami Club" },
  });
  fireEvent.click(submit);
  await waitFor(() => expect(onGone).toHaveBeenCalled());
  expect(deleteOrganization).toHaveBeenCalledWith(2);
});

it("offers another try when the club does not load", async () => {
  vi.mocked(getOrganizationData).mockRejectedValue(new Error("500"));
  vi.mocked(getAdminsInOrg).mockResolvedValue([]);
  vi.mocked(getCalendarSources).mockResolvedValue({ calendar_sources: [] });
  render(
    <Providers>
      <ClubManager org={org} onGone={onGone} />
    </Providers>,
  );
  expect(await screen.findByText("This club could not be loaded.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
});
