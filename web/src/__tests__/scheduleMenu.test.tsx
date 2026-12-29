import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { Account, AccountProvider } from "../app/components/frame/Account";
import { api, API_BASE_URL } from "../app/utils/api/api";
import { useCalendar } from "../context/CalendarContext";
import Providers from "../app/components/frame/Providers";

vi.unmock("~/app/utils/api/schedules");

const get = vi.spyOn(api, "get");
const post = vi.spyOn(api, "post");
const del = vi.spyOn(api, "delete");

let semesters: { id: number; name: string; is_shared?: boolean }[];
/** The courses of a schedule, by its id. */
let taken: Record<number, unknown[]>;

function InView() {
  const { day, goTo } = useCalendar();
  return (
    <>
      <output aria-label="Day">{day}</output>
      <button onClick={() => goTo(new Date())}>Today</button>
    </>
  );
}
const inView = () => screen.getByRole("status", { name: "Day" });

beforeEach(() => {
  [post, del].forEach((method) => method.mockReset());
  taken = {};
  semesters = [
    { id: 2, name: "Spring 2027" },
    { id: 1, name: "Fall 2026" },
  ];
  get.mockImplementation((_path, options) => {
    const { schedule_id = 2 } = (options?.params ?? {}) as { schedule_id?: number };
    const name = semesters.find(({ id }) => id === schedule_id)?.name;
    return Promise.resolve({
      data: { schedule_id, name, semesters, courses: taken[schedule_id] ?? [], clubs: [] },
    });
  });
});

function renderMenu() {
  render(
    <Providers>
      <AccountProvider>
        <Account />
        <InView />
      </AccountProvider>
    </Providers>,
  );
}

const trigger = (name: string) =>
  screen.findByRole("button", { name: `Account, Test User, ${name}` });

async function choose(from: string, item: string) {
  fireEvent.click(await trigger(from));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

it.each([
  ["with classes, to the first of them", ["A"], "2026-08-25"],
  ["without, about to its beginning", [], "2026-08-31"],
])("takes the calendar to a semester %s, and back", async (_, chosen, first) => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-25T15:00:00Z") });
  const terms = [{ chosen, sections: [{ name: "A", first_day: "2026-08-25" }] }];
  taken = { 1: [{ org_id: 5, name: "15-122 Imperative Computation", terms }] };
  renderMenu();
  for (const back of [
    () => fireEvent.click(screen.getByRole("button", { name: "Today" })),
    () => choose("Fall 2026", "Spring 2027"),
  ]) {
    await choose("Spring 2027", "Fall 2026");
    await trigger("Fall 2026");
    await waitFor(() => expect(inView()).toHaveTextContent(first));
    await back();
    await trigger("Spring 2027");
    expect(inView()).toHaveTextContent("2027-01-25");
  }
  vi.useRealTimers();
});

it.each([
  ["stays in the semester of its address", 1, "Fall 2026"],
  ["is in this one when that semester is gone", 9, "Spring 2027"],
])("%s after a reload", async (_, id, name) => {
  window.history.replaceState(null, "", `/?day=2026-09-14&semester=${id}`);
  const answer = get.getMockImplementation()!;
  get.mockImplementation((path, options) =>
    answer(path, (options?.params as { schedule_id?: number })?.schedule_id === 9 ? {} : options),
  );
  renderMenu();
  expect(await trigger(name)).toBeInTheDocument();
  expect(inView()).toHaveTextContent("2026-09-14");
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  expect(await trigger("Spring 2027")).toBeInTheDocument();
  window.history.replaceState(null, "", "/");
});

it("has nothing to choose in the first semester", async () => {
  semesters = [{ id: 2, name: "Spring 2027" }];
  renderMenu();
  fireEvent.click(await trigger("Spring 2027"));
  expect((await screen.findAllByRole("menuitem"))[0]).toHaveTextContent("Find a time");
});

it("leads back from a semester that does not load", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  renderMenu();
  await trigger("Spring 2027");
  const answer = get.getMockImplementation()!;
  get.mockImplementation((path, options) =>
    (options?.params as { schedule_id?: number })?.schedule_id === 1
      ? Promise.reject(new Error("Network Error"))
      : answer(path, options),
  );
  await choose("Spring 2027", "Fall 2026");
  fireEvent.click(await screen.findByRole("button", { name: /^Account, Test User$/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Spring 2027" }));
  expect(await trigger("Spring 2027")).toBeInTheDocument();
});

it("says in the menu that there is a link for other calendars", async () => {
  semesters[0]!.is_shared = true;
  renderMenu();
  fireEvent.click(await trigger("Spring 2027"));
  expect(await screen.findByRole("menuitem", { name: "Add to another calendar On" })).toBeVisible();
});

it("puts the schedule in another calendar app, until the link is turned off", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  post.mockResolvedValue({ data: { token: "abc" } });
  del.mockResolvedValue({ data: {} });
  renderMenu();
  // Whichever is shown, other apps get the newest.
  await choose("Spring 2027", "Fall 2026");
  await choose("Fall 2026", "Add to another calendar");

  // Whoever has the link can see the schedule, so looking at this does not make one.
  const create = await screen.findByRole("button", { name: "Create link" });
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(create);
  const feed = `${API_BASE_URL}/feeds/abc.ics`;
  expect(await screen.findByRole("link", { name: "Apple Calendar" })).toHaveAttribute(
    "href",
    feed.replace(/^https?:/, "webcal:"),
  );
  expect(post.mock.calls[0]?.[0]).toBe("/schedules/2/feed");
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(feed));

  fireEvent.click(screen.getByRole("button", { name: "Turn off link" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(del.mock.calls.map(([path]) => path)).toEqual(["/schedules/2/feed"]);
  vi.unstubAllGlobals();
});
