import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { forgetAll } from "../app/data/store";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useRouter } from "next/navigation";
import Providers from "../app/components/frame/Providers";
import ManagePanel from "../app/components/manage/ManagePanel";
import ManagerPage from "../app/manager/page";
import { ApiError } from "../app/utils/api/api";
import { getClaims } from "../app/utils/api/claims";
import { acceptHosting, getHostRequests } from "../app/utils/api/events";
import { getCalendars, linkCalendar } from "../app/utils/api/linkedCalendars";
import {
  addPeople,
  deleteOrganization,
  getMyOrganizations,
  getOrgSummary,
  getPeople,
  removePerson,
  updateOrganization,
  updatePerson,
} from "../app/utils/api/organizations";
import type { AdminInOrg, CalendarSourceType, Org, OrgSummary } from "../app/utils/types";
import { useAuth } from "../context/AuthContext";
import { clubOf } from "./hosts";

vi.mock("../app/utils/api/claims");
vi.mock("../app/utils/api/events");
vi.mock("../app/utils/api/linkedCalendars");
vi.mock("../app/utils/api/organizations", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  addPeople: vi.fn(),
  deleteOrganization: vi.fn(),
  getMyOrganizations: vi.fn(),
  getOrgSummary: vi.fn(),
  getPeople: vi.fn(),
  removePerson: vi.fn(),
  updateOrganization: vi.fn(),
  updatePerson: vi.fn(),
}));

const FEED = "https://calendar.google.com/calendar/ical/origami%40andrew.cmu.edu/public/basic.ics";
const NOW = "2026-12-20T20:14:00Z";

const person = (user_id: number, andrew_id: string, role: string, category_id: number | null) => ({
  user_id,
  andrew_id,
  name: andrew_id,
  has_account: true,
  role,
  category_id,
});
// The signed-in user of vitest.setup is user 1.
const ME = person(1, "me", "admin", null);
const AMY = { ...person(4, "amy1", "manager", null), name: "Amy Lin" };
const link = (more: Partial<CalendarSourceType> = {}): CalendarSourceType => ({
  id: 9,
  url: FEED,
  category_id: 5,
  event_count: 3,
  last_sync_status: "ok",
  last_error: null,
  last_fetched_at: "2026-12-20T19:54:00Z",
  ...more,
});

type Options = { host?: OrgSummary; people?: AdminInOrg[]; links?: CalendarSourceType[] };

async function open({
  host = clubOf({ source: null }),
  people = [ME, AMY],
  links = [],
}: Options = {}) {
  vi.mocked(getOrgSummary).mockResolvedValue(host);
  vi.mocked(getPeople).mockResolvedValue(people);
  vi.mocked(getCalendars).mockResolvedValue(links);
  render(<ManagePanel id={4} />, { wrapper: Providers });
  await screen.findByRole("heading", { name: "People" });
}

const button = (name: string) => screen.getByRole("button", { name });
const rows = (part: string) =>
  within(screen.getByRole("heading", { name: part }).closest("section")!)
    .getAllByRole("listitem")
    .map((row) => row.textContent);
const choose = async (menu: string, item: string) => {
  fireEvent.click(button(menu));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(getClaims).mockResolvedValue([]);
  vi.mocked(getHostRequests).mockResolvedValue([]);
  vi.mocked(getMyOrganizations).mockResolvedValue([]);
});
afterEach(() => void vi.useRealTimers());

describe("who may do what", () => {
  const CHANGES = ["Add people", "Edit description", "Delete club"];
  const there = () => CHANGES.filter((name) => screen.queryByRole("button", { name }));

  it("lets an admin change everything", async () => {
    await open();
    expect(there()).toEqual(CHANGES);
  });

  it("lets someone who can host only link calendars", async () => {
    await open({ people: [{ ...AMY, role: "admin" }, person(1, "me", "manager", null)] });
    expect(there()).toEqual([]);
    expect(button("Link calendar")).toBeInTheDocument();
    expect(rows("People")).toEqual(["Amy Lin amy1Admin", "meCan host"]);
  });

  it("has the link for someone who has not signed in yet", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await open({ people: [ME, { ...AMY, has_account: false }] });
    expect(rows("People")[1]).toBe("Amy Lin amy1 Hasn't signed in yetCopy linkCan host");
    fireEvent.click(button("Copy link"));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/clubs\/4$/));
    vi.unstubAllGlobals();
  });

  it("does not offer to delete what an import would make again", async () => {
    await open({ host: clubOf({ source: "TartanConnect" }) });
    expect(there()).toEqual(["Add people", "Edit description"]);
    cleanup();
    forgetAll();
    await open({ host: clubOf({ type: "COURSE", name: "15-122 Principles" }) });
    expect(screen.getByRole("heading", { name: "Manage 15-122" })).toBeInTheDocument();
    expect(there()).toEqual(["Add people"]);
    expect(button("Edit website")).toBeInTheDocument();
  });

  it("lets a club that was added here say what it is called, its kind and how to join", async () => {
    await open({ host: clubOf({ source: null, tags: ["Social"], join_url: null }) });
    fireEvent.click(button("Edit description"));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Club name"), { target: { value: "Folders" } });
    fireEvent.click(dialog.getByRole("button", { name: "Making" }));
    fireEvent.change(dialog.getByLabelText("Link to join"), { target: { value: "discord.gg/x" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(updateOrganization).toHaveBeenCalled());
    expect(vi.mocked(updateOrganization).mock.lastCall![1]).toMatchObject({
      name: "Folders",
      tags: ["Social", "Maker Activities"],
      join_url: "https://discord.gg/x",
    });
  });

  it("says no to someone who does not run it", async () => {
    vi.mocked(getOrgSummary).mockResolvedValue(clubOf());
    vi.mocked(getPeople).mockRejectedValue(new ApiError(403));
    render(<ManagePanel id={4} />, { wrapper: Providers });
    expect(await screen.findByText(/^You don't have access to this page/)).toBeInTheDocument();
  });
});

it("answers another host for this club only", async () => {
  const gala = {
    event_id: 8,
    day: "2027-01-22",
    title: "Gala",
    host: "KGB",
    asked: "Origami Club",
    is_you: false,
  };
  const requests = [
    { ...gala, org_id: 4 },
    { ...gala, event_id: 9, title: "Ball", org_id: 5 },
  ];
  vi.mocked(getHostRequests).mockResolvedValue(requests);
  await open({ people: [person(1, "me", "manager", null)] });
  fireEvent.click(
    await screen.findByRole("button", { name: "Accept Origami Club co-hosting Gala" }),
  );
  expect(acceptHosting).toHaveBeenCalledWith(8);
  expect(screen.queryByText("Ball")).not.toBeInTheDocument();
});

describe("calendars", () => {
  it("say when they were read, or why they could not be", async () => {
    const failed = { last_sync_status: "error", last_error: "This calendar is private." };
    await open({
      links: [link(), link({ id: 10, url: "https://a.edu/a.ics", ...failed })],
    });
    expect(rows("Calendars")).toEqual([
      "origami@andrew.cmu.edu3 events, synced 20 min ago",
      "a.edu/a.icsThis calendar is private. Last synced 20 min ago.",
    ]);
  });

  it("are read again when asked, and say why they cannot be", async () => {
    vi.mocked(linkCalendar).mockRejectedValue(
      new ApiError(400, { error: "That is a secret address." }),
    );
    await open({ links: [link()] });
    await choose("Options for origami@andrew.cmu.edu", "Sync now");
    expect(await screen.findByText("That is a secret address.")).toBeInTheDocument();
    expect(linkCalendar).toHaveBeenCalledWith(4, { url: FEED, category_id: 5 });
  });
});

describe("people", () => {
  const add = async (ids: string) => {
    fireEvent.click(button("Add people"));
    fireEvent.change(await screen.findByLabelText("Andrew IDs"), { target: { value: ids } });
    fireEvent.click(button("Add"));
  };

  it("are added several at once, and those who already have access are named", async () => {
    vi.mocked(addPeople).mockResolvedValue({ already: ["amy1@andrew.cmu.edu"] });
    await open();
    await add("acarnegi, amy1@andrew.cmu.edu");
    expect(await screen.findByRole("alert")).toHaveTextContent("amy1 already has access.");
    const added = ["acarnegi@andrew.cmu.edu", "amy1@andrew.cmu.edu"];
    expect(addPeople).toHaveBeenCalledWith(4, added, "manager");
  });

  it("need an Andrew ID", async () => {
    await open();
    await add("acarnegi, joe@gmail.com, Dee Osei");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "joe@gmail.com and Dee Osei are not Andrew IDs. Enter the part before @andrew.cmu.edu.",
    );
    expect(addPeople).not.toHaveBeenCalled();
  });

  it("get all of a role, also those who had only a part", async () => {
    await open({ people: [ME, person(4, "amy1", "manager", 5)] });
    await choose("amy1: Can host some events", "Admin");
    expect(updatePerson).toHaveBeenCalledWith(4, 4, "admin", null);
  });

  it("can leave, but not the only admin", async () => {
    await open();
    await choose("me: Admin", "Leave");
    const leave = await screen.findByRole("button", { name: "Leave" });
    expect(screen.getByText(/at least one admin/)).toBeInTheDocument();
    expect(leave).toBeDisabled();
  });

  it("leave for good, and the panel closes", async () => {
    window.history.replaceState(null, "", "/clubs/4?open=manage-4");
    await open({ people: [person(1, "me", "manager", null), { ...AMY, role: "admin" }] });
    await choose("me: Can host", "Leave");
    fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(removePerson).toHaveBeenCalledWith(4, 1);
  });
});

it("deletes the club only after its name is typed", async () => {
  await open();
  fireEvent.click(button("Delete club"));
  const dialog = within(await screen.findByRole("dialog"));
  const submit = dialog.getByRole("button", { name: "Delete club" });
  expect(submit).toBeDisabled();
  const field = dialog.getByLabelText("Type Origami Club to confirm");
  fireEvent.change(field, { target: { value: "Origami Club" } });
  fireEvent.click(submit);
  await waitFor(() => expect(deleteOrganization).toHaveBeenCalledWith(4));
});

describe("the old address", () => {
  const HOSTS: Org[] = [
    { id: 3, name: "KGB", type: "CLUB" },
    { id: 7, name: "15-122 Principles", type: "COURSE" },
  ];
  const claim = { id: 1, org_id: 7, host: "", name: null, email: "", note: "", sent: NOW };
  it.each([
    ["the page they run", HOSTS, [], "/clubs/3?open=manage-3"],
    ["where someone waits", HOSTS, [claim], "/courses/15-122?open=manage-7"],
    ["the calendar without any", [], [], "/"],
  ])("leads to %s", async (_, hosts, claims, path) => {
    vi.mocked(getMyOrganizations).mockResolvedValue(hosts);
    vi.mocked(getClaims).mockResolvedValue(claims);
    render(<ManagerPage />, { wrapper: Providers });
    await waitFor(() => expect(useRouter().replace).toHaveBeenCalledWith(path));
  });

  it("has what people ask for a site admin", async () => {
    const me = useAuth().dbUser!;
    me.is_site_admin = true;
    onTestFinished(() => void (me.is_site_admin = false));
    vi.mocked(getClaims).mockResolvedValue([{ ...claim, host: "KGB", name: "Ada Lee" }]);
    render(<ManagerPage />, { wrapper: Providers });
    expect(await screen.findByRole("button", { name: "Approve Ada Lee for KGB" })).toBeEnabled();
    expect(useRouter().replace).not.toHaveBeenCalled();
  });
});
