import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { Account, AccountProvider } from "../app/components/frame/Account";
import { api, API_BASE_URL } from "../app/utils/api/api";
import { useSchedule } from "../context/ScheduleContext";
import { Providers } from "./test-utils";

vi.unmock("~/app/utils/api/schedules");

const get = vi.spyOn(api, "get");
const post = vi.spyOn(api, "post");
const patch = vi.spyOn(api, "patch");
const del = vi.spyOn(api, "delete");

let saved: { id: number; name: string }[];

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  localStorage.clear();
  [post, patch, del].forEach((method) => method.mockReset());
  saved = [
    { id: 1, name: "Fall 26" },
    { id: 2, name: "Spring 27" },
  ];
  get.mockImplementation((path) =>
    Promise.resolve({
      data: path === "/schedules" ? saved : { schedule_id: saved[0]?.id, courses: [], clubs: [] },
    }),
  );
});

function Current() {
  const { currentScheduleId, setCurrentScheduleId } = useSchedule();
  return (
    <>
      <output>{currentScheduleId}</output>
      <button onClick={() => setCurrentScheduleId(9)}>First-run setup</button>
    </>
  );
}

function renderMenu() {
  render(
    <Providers>
      <AccountProvider>
        <Account />
      </AccountProvider>
      <Current />
    </Providers>,
  );
}

const current = () => screen.getByRole("status", { name: "" }).textContent;
const trigger = (name: string) => screen.findByRole("button", { name: `Schedule: ${name}` });

async function choose(from: string, item: string) {
  fireEvent.click(await trigger(from));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

it("switches schedules", async () => {
  renderMenu();
  await choose("Fall 26", "Spring 27");

  expect(await trigger("Spring 27")).toBeInTheDocument();
});

it("creates a schedule, keeps the name after a failure, and switches to it", async () => {
  renderMenu();
  await choose("Fall 26", "New schedule");
  const name = screen.getByRole("textbox", { name: "Name" });
  const create = screen.getByRole("button", { name: "Create" });
  expect(create).toBeDisabled();
  fireEvent.change(name, { target: { value: " Summer " } });

  post.mockRejectedValueOnce(new Error("Network Error"));
  fireEvent.click(create);
  expect(await screen.findByText("Couldn't create the schedule. Try again.")).toBeInTheDocument();
  expect(name).toHaveValue(" Summer ");

  post.mockResolvedValueOnce({ data: { id: 3, name: "Summer" } });
  fireEvent.click(create);
  expect(await trigger("Summer")).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
});

it("renames the current schedule", async () => {
  patch.mockResolvedValue({ data: {} });
  renderMenu();
  await choose("Fall 26", "Rename schedule");
  const name = screen.getByRole("textbox", { name: "Name" });
  expect(name).toHaveValue("Fall 26");
  fireEvent.change(name, { target: { value: "Fall" } });
  fireEvent.click(screen.getByRole("button", { name: "Rename" }));

  expect(await trigger("Fall")).toBeInTheDocument();
  expect(patch.mock.calls[0]?.slice(0, 2)).toEqual(["/schedules/1", { name: "Fall" }]);
});

it("asks before deleting, then moves to the next schedule", async () => {
  del.mockResolvedValue({ data: {} });
  renderMenu();
  await choose("Fall 26", "Delete schedule");
  expect(screen.getByText("Delete Fall 26?")).toBeInTheDocument();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(del).not.toHaveBeenCalled();

  await choose("Fall 26", "Delete schedule");
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(await trigger("Spring 27")).toBeInTheDocument();
  expect(del.mock.calls.map(([path]) => path)).toEqual(["/schedules/1"]);
});

it("puts the schedule in another calendar app, until the link is turned off", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  post.mockResolvedValue({ data: { token: "abc" } });
  del.mockResolvedValue({ data: {} });
  renderMenu();
  await choose("Fall 26", "Add to your calendar");

  const feed = `${API_BASE_URL}/feeds/abc.ics`;
  const google = await screen.findByRole("link", { name: "Google Calendar" });
  expect(new URL(google.getAttribute("href")!).searchParams.get("cid")).toBe(
    feed.replace(/^https?:/, "webcal:"),
  );
  expect(post.mock.calls[0]?.[0]).toBe("/schedules/1/feed");
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(feed));

  fireEvent.click(screen.getByRole("button", { name: "Turn off link" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(del.mock.calls.map(([path]) => path)).toEqual(["/schedules/1/feed"]);
  vi.unstubAllGlobals();
});

const noneTrigger = () => screen.findByRole("button", { name: "Schedules" });

it("offers a new schedule once the last one is gone, and when a page asks for one", async () => {
  saved = [{ id: 1, name: "Fall 26" }];
  del.mockResolvedValue({ data: {} });
  renderMenu();
  await choose("Fall 26", "Delete schedule");
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  fireEvent.click(await noneTrigger());
  expect(await screen.findAllByRole("menuitem")).toHaveLength(1);
  expect(screen.getByRole("menuitem", { name: "New schedule" })).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

  act(() => void window.dispatchEvent(new Event("createSchedule")));
  expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
});

it("picks up a schedule that was created elsewhere", async () => {
  saved = [];
  renderMenu();
  await noneTrigger();
  saved = [{ id: 9, name: "My week" }];
  fireEvent.click(screen.getByRole("button", { name: "First-run setup" }));

  expect(await trigger("My week")).toBeInTheDocument();
});

it("does not pass a failed load off as having no schedules", async () => {
  get.mockRejectedValue(new Error("Network Error"));
  renderMenu();
  fireEvent.click(await noneTrigger());
  const reload = await screen.findByRole("menuitem", { name: "Reload schedules" });
  expect(screen.queryByRole("menuitem", { name: "New schedule" })).not.toBeInTheDocument();

  get.mockResolvedValue({ data: saved });
  fireEvent.click(reload);
  await waitFor(() => expect(reload).not.toBeInTheDocument());
  fireEvent.click(await noneTrigger());
  expect(await screen.findByRole("menuitem", { name: "Fall 26" })).toBeInTheDocument();
});
