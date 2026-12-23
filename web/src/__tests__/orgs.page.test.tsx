import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { EventInput } from "@fullcalendar/core";
import axios from "axios";
import OrgPage from "../app/orgs/[id]/page";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import { Providers } from "./test-utils";

const replace = vi.fn();
const router = { replace };
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "4" }),
  usePathname: () => "/orgs/4",
  useRouter: () => router,
}));

vi.mock("../app/utils/api/schedules", () => ({ getSchedule: vi.fn() }));

vi.mock("../app/components/Calendar", () => ({
  default: ({ events, date }: { events: EventInput[]; date?: string }) => (
    <div data-testid="calendar" data-date={date}>
      {events.map((event) => `${event.title} ${event.backgroundColor}`).join()}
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
  upcoming: [meeting],
  past: [],
};

function open(summary: object | Error) {
  vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
  vi.spyOn(api, "get").mockImplementation((path) => {
    if (path.endsWith("/summary"))
      return summary instanceof Error
        ? Promise.reject(summary)
        : Promise.resolve({ data: summary });
    return Promise.resolve({
      data: { ...org, categories: [{ id: 5, name: "Main" }], events: { Main: [meeting] } },
    });
  });
  render(
    <Providers>
      <OrgPage />
    </Providers>,
  );
}

describe("OrgPage", () => {
  beforeEach(() => {
    replace.mockClear();
    vi.mocked(getSchedule).mockResolvedValue({ schedule_id: 1, courses: [], clubs: [] });
  });

  it("previews the org's meetings and colors them once it is in the schedule", async () => {
    // The club was in this schedule before, with its category hidden.
    localStorage.setItem("categoryVisibility", JSON.stringify({ 1: [] }));
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    open(org);

    const add = await screen.findByRole("button", { name: "Add to schedule" });
    const calendar = screen.getByTestId("calendar");
    await vi.waitFor(() => expect(calendar).toHaveTextContent("Folding #6b7280"));
    expect(screen.getByTestId("calendar")).toHaveAttribute("data-date", meeting.start_datetime);

    fireEvent.click(add);
    expect(await screen.findByText("In your schedule")).toBeInTheDocument();
    expect(calendar).toHaveTextContent("Folding #f26d6d");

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

  it("says when there is no such org", async () => {
    open(Object.assign(new Error(), { response: { status: 404, statusText: "NOT FOUND" } }));
    expect(await screen.findByText("Organization not found")).toBeInTheDocument();
  });
});
