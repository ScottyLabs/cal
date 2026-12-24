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

function Opener({ anchored }: { anchored: boolean }) {
  const { openDetails } = useEventState();
  const anchorRect = new DOMRect(100, 100, 50, 20);
  const position = anchored ? { x: 0, y: 0, anchorRect } : undefined;
  return <button onClick={() => openDetails(7, clicked, position)}>Learn more</button>;
}

function open(anchored: boolean) {
  render(
    <Providers>
      <Opener anchored={anchored} />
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
    Promise.resolve({ data: path === "/events/7" ? event : [] }),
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
