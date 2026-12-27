import { beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import Calendar from "../app/components/calendar/Calendar";
import { addOrgToSchedule, removeOrgFromSchedule } from "../app/utils/api/organizations";
import { chooseSection, getSchedule } from "../app/utils/api/schedules";
import { useSchedule } from "../context/ScheduleContext";
import Providers from "../app/components/frame/Providers";

vi.mock("../app/utils/api/schedules");
vi.mock("../app/utils/api/calendar", () => ({ fetchSessions: () => Promise.resolve([]) }));
vi.mock("../app/utils/api/organizations", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  addOrgToSchedule: vi.fn(),
  removeOrgFromSchedule: vi.fn(),
}));

function Courses() {
  const { courses, unfollow } = useSchedule();
  return courses.map((course) => (
    <button key={course.org_id} onClick={() => void unfollow(course.org_id)}>
      Unfollow {course.name}
    </button>
  ));
}

const term = (semester: string, chosen: string[]) => ({
  semester,
  chosen,
  needs: null,
  sections: [],
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(addOrgToSchedule).mockResolvedValue({} as never);
  vi.mocked(removeOrgFromSchedule).mockResolvedValue(undefined);
  vi.mocked(getSchedule).mockResolvedValue({
    schedule_id: 1,
    clubs: [],
    courses: [
      {
        org_id: 5,
        name: "15-122 Principles",
        terms: [term("Spring_27", ["Lec 2", "B"]), term("Summer1_27", [])] as never,
      },
    ],
  });
});

it("brings a course back with its sections when unfollowing is undone", async () => {
  render(
    <Providers>
      <Courses />
    </Providers>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Unfollow 15-122 Principles" }));
  expect(screen.queryByText("Unfollow 15-122 Principles")).not.toBeInTheDocument();

  fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
  expect(screen.getByText("Unfollow 15-122 Principles")).toBeInTheDocument();
  await waitFor(() =>
    expect(vi.mocked(chooseSection).mock.calls).toEqual([
      [1, 5, "Spring_27", "Lec 2"],
      [1, 5, "Spring_27", "B"],
      [1, 5, "Summer1_27", null],
    ]),
  );
});

it("loads the schedule again once a course is really gone", async () => {
  let finish: () => void = () => {};
  vi.mocked(removeOrgFromSchedule).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  render(
    <Providers>
      <Courses />
    </Providers>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Unfollow 15-122 Principles" }));
  const before = vi.mocked(getSchedule).mock.calls.length;
  finish();
  await waitFor(() => expect(getSchedule).toHaveBeenCalledTimes(before + 1));
});

it("shows a course again that comes back with one of its sections", async () => {
  function Reload() {
    const { reloadSchedule } = useSchedule();
    return <button onClick={() => void reloadSchedule()}>Section chosen</button>;
  }
  const full = await getSchedule();
  render(
    <Providers>
      <Courses />
      <Reload />
    </Providers>,
  );
  const name = "Unfollow 15-122 Principles";
  const button = await screen.findByRole("button", { name });
  vi.mocked(getSchedule).mockResolvedValue({ ...full, courses: [] });
  fireEvent.click(button);
  await waitFor(() => expect(screen.queryByText(name)).not.toBeInTheDocument());
  await act(async () => {});
  vi.mocked(getSchedule).mockResolvedValue(full);
  fireEvent.click(screen.getByRole("button", { name: "Section chosen" }));
  expect(await screen.findByText(name)).toBeInTheDocument();
});

it("says so when the schedule does not load, and tries again", async () => {
  const full = await getSchedule();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(getSchedule).mockRejectedValue(new Error("503"));
  render(
    <Providers>
      <Calendar />
    </Providers>,
  );
  expect(await screen.findByText("Couldn't load your calendar.")).toBeInTheDocument();
  vi.mocked(getSchedule).mockResolvedValue(full);
  fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]!);
  await waitFor(() =>
    expect(screen.queryByText("Couldn't load your calendar.")).not.toBeInTheDocument(),
  );
});
