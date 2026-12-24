import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { EventInput } from "@fullcalendar/core";
import axios from "axios";
import CoursePage from "../app/courses/[number]/page";
import { api } from "../app/utils/api/api";
import { getSchedule } from "../app/utils/api/schedules";
import type { Course, CourseTerm, ScheduledSection } from "../app/utils/types";
import { Providers } from "./test-utils";

vi.mock("next/navigation", () => ({
  useParams: () => ({ number: "15-122" }),
  usePathname: () => "/courses/15-122",
  useRouter: () => ({}),
}));

vi.mock("../app/utils/api/schedules", async (original) => ({
  ...(await original<object>()),
  getSchedule: vi.fn(),
}));

vi.mock("../app/components/Calendar", () => ({
  default: ({ events }: { events: EventInput[] }) => (
    <div data-testid="calendar">
      {events
        .map(({ title, start, end }) => `${title} ${start as string} ${end as string}`)
        .join("; ")}
    </div>
  ),
}));

const section = (name: string, hour: number, days: "FR"[] | "TU"[] = ["FR"]): ScheduledSection => ({
  name,
  is_lecture: name.startsWith("Lec"),
  location: "Pittsburgh, Pennsylvania",
  event_timezone: "America/New_York",
  first_day: "2099-01-19",
  last_day: "2099-04-30",
  meetings: [
    {
      days,
      start_datetime: `2099-01-19T${hour}:00:00.000Z`,
      end_datetime: `2099-01-19T${hour}:50:00.000Z`,
      starts: [`2099-01-23T${hour}:00:00.000Z`],
    },
  ],
});

const sections = [section("Lec", 14, ["TU"]), section("A", 15), section("B", 16)];
const inSchedule = (
  org_id: number,
  name: string,
  rest: Partial<CourseTerm> & Pick<CourseTerm, "sections">,
) =>
  ({
    org_id,
    name,
    type: "COURSE",
    categories: [],
    events: {},
    terms: [{ semester: "Spring_99", chosen: [], needs: null, missing: [], ...rest }],
  }) as unknown as Course;
const matrices = inSchedule(9, "21-241 Matrices", { sections: [section("C", 16)], chosen: ["C"] });

const put = vi.spyOn(api, "put");

function open(
  schedule: Partial<Awaited<ReturnType<typeof getSchedule>>>,
  terms = [{ semester: "Spring_99", sections }],
) {
  vi.mocked(getSchedule).mockResolvedValue({ courses: [], clubs: [], ...schedule });
  vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
  vi.spyOn(api, "get").mockResolvedValue({
    data: { org_id: 3, number: "15-122", name: "Principles", last_offered: "Fall_98", terms },
  });
  render(
    <Providers>
      <CoursePage />
    </Providers>,
  );
}

describe("CoursePage", () => {
  beforeEach(() => {
    put.mockReset().mockResolvedValue({ data: {} });
  });

  it("chooses a section, also for a course that is not in the schedule yet", async () => {
    open({ schedule_id: 1 });
    await screen.findByRole("button", { name: "Add to schedule" });

    vi.mocked(getSchedule).mockResolvedValue({
      schedule_id: 1,
      clubs: [],
      courses: [inSchedule(3, "15-122 Principles", { sections, chosen: ["Lec", "B"] })],
    });
    fireEvent.mouseEnter(screen.getByRole("button", { name: /^B/ }));
    expect(screen.getByTestId("calendar")).toHaveTextContent(/15-122 B .*; 15-122 Lec /);
    fireEvent.click(screen.getByRole("button", { name: /^B/ }));

    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: /^B/ })).toHaveAttribute("aria-pressed", "true"),
    );
    await vi.waitFor(() => expect(screen.getByTestId("calendar")).toBeEmptyDOMElement());
    expect(put).toHaveBeenCalledWith("/schedule/1/courses/3/section", {
      semester: "Spring_99",
      section: "B",
    });
    expect(screen.getByRole("button", { name: /^A/ })).toHaveAttribute("aria-pressed", "false");
    // The one lecture comes with either.
    expect(screen.queryByRole("button", { name: /^Lec/ })).not.toBeInTheDocument();
  });

  it("previews a section with its lecture, leaving out what the calendar has", async () => {
    open({
      schedule_id: 1,
      courses: [inSchedule(3, "15-122 Principles", { sections, chosen: ["Lec", "B"] })],
    });
    const calendar = await screen.findByTestId("calendar");
    await screen.findByText("In your schedule");
    const row = await screen.findByRole("button", { name: /^A/ });

    fireEvent.focus(row);
    expect(calendar).toHaveTextContent(
      "15-122 A 2099-01-23T15:00:00.000Z 2099-01-23T15:50:00.000Z",
    );
    expect(calendar).not.toHaveTextContent("Lec");

    fireEvent.blur(row);
    expect(calendar).toBeEmptyDOMElement();
  });

  it("names the courses that meet at the same time", async () => {
    open({ schedule_id: 1, courses: [matrices] });

    expect(await screen.findByText("Overlaps 21-241")).toBeInTheDocument();
    const overlapping = screen.getByRole("button", { name: /Overlaps/ });
    expect(within(overlapping).getByText("B")).toBeInTheDocument();
  });

  it("asks for a schedule first when there is none", async () => {
    const create = vi.fn();
    window.addEventListener("createSchedule", create, { once: true });
    open({});
    await screen.findByRole("button", { name: "Create schedule" });

    fireEvent.click(screen.getByRole("button", { name: /^A/ }));

    expect(create).toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it("says when the course last ran", async () => {
    open({ schedule_id: 1 }, []);
    expect(await screen.findByText("Last offered Fall 2098")).toBeInTheDocument();
  });
});
