import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { EventInput } from "@fullcalendar/core";
import axios from "axios";
import OrgLayout from "../app/orgs/[id]/layout";
import OrgPage from "../app/orgs/[id]/page";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { Club } from "../app/utils/types";
import { memory } from "../app/hooks/useRemembered";
import { Providers } from "./test-utils";

const replace = vi.fn();
const notFound = vi.fn();
const router = { replace };
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "4" }),
  usePathname: () => "/orgs/4",
  useRouter: () => router,
  notFound: () => notFound() as unknown,
}));

vi.mock("../app/utils/api/schedules", () => ({ getSchedule: vi.fn() }));

vi.mock("../app/components/Calendar", () => ({
  default: ({ events, date }: { events: EventInput[]; date?: string }) => (
    <div data-testid="calendar" data-date={date}>
      {events.map((event) => `${event.title} ${event.extendedProps?.color ?? "grey"}`).join()}
    </div>
  ),
}));

const meeting = {
  id: 10,
  event_id: 2,
  org_id: 4,
  category_id: 5,
  title: "Folding",
  location: "DH 1211",
  start_datetime: "2099-01-19T22:00:00+00:00",
  end_datetime: "2099-01-19T23:00:00+00:00",
  event_timezone: "America/New_York",
  is_all_day: false,
  org: "Origami Club",
};
const org = {
  org_id: 4,
  name: "Origami Club",
  type: "CLUB",
  description: null,
  topics: ["Art"],
  upcoming: [meeting],
  past: [],
};

const clubs = [
  { id: 4, name: "Origami Club", topics: ["Art"] },
  { id: 5, name: "Cosplay", topics: ["Art", "Entertainment"] },
  { id: 6, name: "Fencing", topics: ["Sports"] },
];

function open(summary: object | Error) {
  vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
  vi.spyOn(api, "get").mockImplementation((path) => {
    if (path.endsWith("/summary"))
      return summary instanceof Error
        ? Promise.reject(summary)
        : Promise.resolve({ data: summary });
    if (path.endsWith("/clubs")) return Promise.resolve({ data: clubs });
    return Promise.resolve({ data: [] });
  });
  render(
    <Providers>
      <OrgPage />
    </Providers>,
  );
}

describe("OrgPage", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "America/New_York");
    memory.clear();
    replace.mockClear();
    notFound.mockClear();
    vi.mocked(getSchedule).mockResolvedValue({ schedule_id: 1, courses: [], clubs: [] });
  });

  it("previews the org's meetings and colors them once it is in the schedule", async () => {
    // The club was in this schedule before, with its category hidden.
    localStorage.setItem("hiddenCategories", JSON.stringify({ 1: [5] }));
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open(org);

    const add = await screen.findByRole("button", { name: "Add to schedule" });
    const calendar = screen.getByTestId("calendar");
    await vi.waitFor(() => expect(calendar).toHaveTextContent("Folding grey"));
    expect(screen.getByTestId("calendar")).toHaveAttribute("data-date", meeting.start_datetime);

    const club = { ...org, categories: [{ id: 5, name: "Main" }], events: { Main: [meeting] } };
    vi.mocked(getSchedule).mockResolvedValue({
      schedule_id: 1,
      courses: [],
      clubs: [club as unknown as Club],
    });
    fireEvent.click(add);
    expect(await screen.findByText("In your schedule")).toBeInTheDocument();
    expect(calendar).toHaveTextContent("Folding #e07b1a");

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByRole("button", { name: "Add to schedule" })).toBeInTheDocument();
    expect(post.mock.calls.map(([path, body]) => [path, body])).toEqual([
      ["/users/add_org_to_schedule", { schedule_id: 1, org_id: 4 }],
      ["/users/remove_org_from_schedule", { schedule_id: 1, org_id: 4 }],
    ]);
  });

  it("asks for a schedule first when there is none", async () => {
    vi.mocked(getSchedule).mockResolvedValue({ courses: [], clubs: [] });
    const create = vi.fn();
    window.addEventListener("createSchedule", create, { once: true });
    open(org);

    fireEvent.click(await screen.findByRole("button", { name: "Create schedule" }));
    expect(create).toHaveBeenCalled();
  });

  it("sends a course's org to the course page", async () => {
    open({ ...org, type: "COURSE", name: "15-122 Principles of Imperative Computation" });
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/courses/15-122"));
  });

  it("is not found for an unknown id", async () => {
    open(Object.assign(new Error(), { response: { status: 404, statusText: "NOT FOUND" } }));
    await vi.waitFor(() => expect(notFound).toHaveBeenCalled());
  });

  it("is not found for an id that is not a number, without asking the API", async () => {
    const layout = (id: string) => OrgLayout({ children: "page", params: Promise.resolve({ id }) });
    expect(await layout("4")).toBe("page");
    expect(notFound).not.toHaveBeenCalled();
    await layout("abc");
    expect(notFound).toHaveBeenCalled();
  });

  it("offers a retry when the club does not load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    open(new Error("500"));
    const retry = await screen.findByRole("button", { name: "Try again" });
    vi.mocked(api.get).mockImplementation((path) =>
      Promise.resolve({ data: path.endsWith("/clubs") ? clubs : org }),
    );
    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Origami Club" })).toBeInTheDocument();
  });

  it("says when it meets and who is welcome, apart from single events", async () => {
    const weekly = ["01-20", "01-27", "02-03"].map((day, i) => ({
      ...meeting,
      id: 20 + i,
      event_id: 20 + i,
      description: "Art, Free Food, Open to Non-Members",
      start_datetime: `2099-${day}T00:00:00+00:00`,
      end_datetime: `2099-${day}T01:00:00+00:00`,
    }));
    const workshop = { ...meeting, title: "Workshop", start_datetime: "2099-03-02T22:00:00+00:00" };
    open({ ...org, upcoming: [...weekly, { ...workshop, end_datetime: "2099-03-02T23:00:00Z" }] });

    const meets = within((await screen.findByText("Meets")).parentElement!);
    expect(meets.getByText(/^Mondays/)).toHaveTextContent("Mondays, 7:00 - 8:00 PM");
    expect(meets.getByText("Next: Mon, Jan 19")).toBeInTheDocument();
    expect(meets.getByText("Open to non-members, free food")).toBeInTheDocument();
    // Adding "Mondays" would only add the first one.
    expect(meets.queryByRole("button", { name: /^Add/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Workshop" })).toBeInTheDocument();
  });

  it("shows what a quiet club did lately, and clubs with the same topics", async () => {
    const past = ["2026-12-09", "2026-12-02", "2026-11-25"].map((day, i) => ({
      ...meeting,
      id: 30 + i,
      start_datetime: `${day}T22:00:00+00:00`,
      end_datetime: `${day}T23:00:00+00:00`,
    }));
    open({ ...org, upcoming: [], past });

    expect(await screen.findByText("Nothing scheduled yet")).toBeInTheDocument();
    expect(screen.getByText(/^Wednesdays/)).toHaveTextContent("Wednesdays, 5:00 - 6:00 PM");
    expect(screen.getByText("Last: Wed, Dec 9")).toBeInTheDocument();
    const similar = within((await screen.findByText("Similar clubs")).parentElement!);
    expect(similar.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/orgs/5",
    ]);
  });
});
