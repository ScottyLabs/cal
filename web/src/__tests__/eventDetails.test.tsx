import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import ModalRender from "../app/components/ModalRender";
import { EventType } from "../app/types/EventType";
import { api } from "../app/utils/api/api";
import { useEventState } from "../context/EventStateContext";
import { Providers } from "./test-utils";

// One occurrence of a weekly event, as the calendar passes it.
const clicked = {
  id: 7,
  title: "Weekly meeting",
  start_datetime: "2027-02-08T22:00:00Z",
  end_datetime: "2027-02-08T23:00:00Z",
} as EventType;

const full = {
  ...clicked,
  start_datetime: "2027-01-11T22:00:00Z",
  end_datetime: "2027-01-11T23:00:00Z",
  event_timezone: "America/New_York",
  description: "<p>Bring a <b>laptop</b></p>",
  org: "ScottyLabs",
  org_id: "4",
  user_is_admin: true,
};

function Opener({ anchored, id }: { anchored: boolean; id: number }) {
  const { openDetails } = useEventState();
  const anchorRect = new DOMRect(100, 100, 50, 20);
  const position = anchored ? { x: 0, y: 0, anchorRect } : undefined;
  return <button onClick={() => openDetails(id, { ...clicked, id }, position)}>Learn more</button>;
}

vi.mock("../app/utils/api/schedules", () => ({
  getSchedule: vi.fn().mockResolvedValue({
    clubs: [],
    courses: [
      {
        org_id: 9,
        type: "COURSE",
        categories: [{ id: 5, name: "Lectures" }],
        events: { Lectures: [{ id: 70, event_id: 7, org_id: 9, category_id: 5 }] },
      },
    ],
  }),
}));

function open(anchored: boolean, id = 7) {
  render(
    <Providers>
      <Opener anchored={anchored} id={id} />
      <ModalRender />
    </Providers>,
  );
  const opener = screen.getByRole("button", { name: "Learn more" });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

function serve(event: object) {
  vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
  vi.spyOn(api, "get").mockImplementation((path) =>
    Promise.resolve({ data: /^\/events\/\d+$/.test(path) ? event : [] }),
  );
}

describe.each([
  ["popover beside the opener", true],
  ["dialog when there is no position", false],
])("event details in a %s", (_, anchored) => {
  beforeEach(() => serve(full));

  it("loads the host, description and Edit, and keeps the clicked occurrence's time", async () => {
    open(anchored);
    expect(await screen.findByRole("link", { name: "ScottyLabs" })).toHaveAttribute(
      "href",
      "/orgs/4",
    );
    expect(screen.getByText("Bring a laptop")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.getByText(/^Mon, Feb 8, 5:00 - 6:00 PM/)).toBeInTheDocument();
  });

  it("hides Edit from people who cannot edit", async () => {
    serve({ ...full, user_is_admin: false });
    open(anchored);
    await screen.findByRole("link", { name: "ScottyLabs" });
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("closes on Escape and returns focus", async () => {
    const opener = open(anchored);
    await screen.findByRole("link", { name: "ScottyLabs" });
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await vi.waitFor(() => expect(opener).toHaveFocus());
  });
});

it("offers to add a section of a scheduled course that is not in the schedule", async () => {
  serve({ ...full, id: 8, org_id: 9, category_id: 5 });
  open(true, 8);
  await screen.findByRole("button", { name: "Edit" });
  expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
});

it("does not offer to add an event of the schedule, and links a class to its course", async () => {
  localStorage.clear();
  serve({ ...full, org: "15-122 Imperative", org_type: "COURSE", org_id: 9, category_id: 5 });
  open(true);
  expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "15-122 Imperative" })).toHaveAttribute(
    "href",
    "/courses/15-122",
  );
  await vi.waitFor(() =>
    expect(screen.queryByRole("button", { name: "Add" })).not.toBeInTheDocument(),
  );
});

it("loads the details again after a failure", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  serve(full);
  vi.spyOn(api, "get").mockRejectedValueOnce(new Error("500"));
  open(true);
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
});
