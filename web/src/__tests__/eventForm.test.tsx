import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import ModalEventForm from "../app/components/ModalEventForm";
import type { EventType } from "../app/types/EventType";
import { createEvent, fetchAllTags, fetchEvent, updateEvent } from "../app/utils/api/events";
import type { CategoryOrg } from "../app/utils/types";
import { ToastProvider } from "../context/ToastContext";

const { select, refresh } = vi.hoisted(() => ({ select: vi.fn(), refresh: vi.fn() }));
vi.mock("../context/EventStateContext", () => ({ useEventState: () => ({}) }));
vi.mock("../context/CalendarContext", () => ({ useCalendar: () => ({ select, refresh }) }));
vi.mock("../app/utils/api/events");

// jsdom has none, and the tag list measures its input with one.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const meetings = {
  id: 5,
  name: "Meetings",
  org_id: "2",
  organization_name: "ScottyLabs",
} as CategoryOrg;

// 6 to 7 PM in Pittsburgh.
const event: EventType = {
  id: 1,
  title: "GBM",
  start_datetime: "2027-01-14T23:00:00.000Z",
  end_datetime: "2027-01-15T00:00:00.000Z",
  is_all_day: false,
  event_timezone: "America/New_York",
  location: "DH 1212",
  org_id: "2",
  org: "ScottyLabs",
  category_id: "5",
  recurrence_rule: null,
};
const weekly = {
  frequency: "WEEKLY",
  interval: 1,
  count: null,
  until: "2027-05-01T03:59:59.000Z",
  by_day: ["TH"],
  by_month: null,
  by_month_day: null,
} as const;

const onClose = vi.fn();
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string) => screen.queryByRole("button", { name });

/** Closes for real, as an open dialog hides the toast from screen readers. */
function Page({ form }: { form: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(true);
  const close = () => {
    onClose();
    setOpen(false);
  };
  return <ToastProvider>{open && form(close)}</ToastProvider>;
}

function add(categories = [meetings]) {
  render(<Page form={(close) => <ModalEventForm categories={categories} onClose={close} />} />);
}

function edit(changes: Partial<EventType> = {}, tags: string[] = []) {
  render(
    <Page
      form={(close) => (
        <ModalEventForm
          event={{ ...event, ...changes } as EventType}
          tags={tags.map((name) => ({ name }))}
          onClose={close}
        />
      )}
    />,
  );
}
const created = () => vi.mocked(createEvent).mock.calls[0]![0];
const updated = () => vi.mocked(updateEvent).mock.calls[0]![1];

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(fetchAllTags).mockResolvedValue([]);
  vi.mocked(createEvent).mockResolvedValue({ status: "event created", event_id: 7 });
  vi.mocked(updateEvent).mockResolvedValue(event);
});

describe("Add event", () => {
  it("adds a weekly meeting, then offers to view it", async () => {
    add();
    type("Title", "GBM");
    type("Starts", "2027-01-14");
    type("Start time", "18:30");
    type("Repeats", "weekly");
    type("Until", "2027-04-29");
    expect(screen.getByText("Thu, Jan 14, 6:30 - 7:30 PM", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Every Thursday until Apr 29")).toBeInTheDocument();
    type("Where", "DH 1212");
    click("Add event");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(created()).toMatchObject({
      title: "GBM",
      org_id: "2",
      category_id: 5,
      start_datetime: "2027-01-14T23:30:00.000Z",
      end_datetime: "2027-01-15T00:30:00.000Z",
      recurrence: "RECURRING",
      recurrence_data: {
        frequency: "WEEKLY",
        by_day: ["TH"],
        until: "2027-04-30T03:59:59.000Z",
        start_datetime: "2027-01-14T23:30:00.000Z",
      },
    });
    expect(refresh).toHaveBeenCalledOnce();
    vi.mocked(fetchEvent).mockResolvedValue({ ...event, id: 7 });
    click("View");
    await waitFor(() =>
      expect(select).toHaveBeenCalledWith(expect.objectContaining({ event_id: 7, title: "GBM" })),
    );
  });

  it("adds an event that goes past midnight", async () => {
    add();
    type("Title", "Movie night");
    type("Starts", "2027-01-15");
    type("Start time", "22:00");
    type("End time", "01:00");
    type("Where", "McConomy");
    click("Add event");

    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(created()).toMatchObject({
      start_datetime: "2027-01-16T03:00:00.000Z",
      end_datetime: "2027-01-16T06:00:00.000Z",
      recurrence: "ONETIME",
    });
  });

  it("says what is missing next to each field, until it is filled in", () => {
    add([meetings, { ...meetings, id: 9, org_id: "3", organization_name: "KGB" }]);
    type("Starts", "2027-01-14");
    type("Start time", "18:00");
    type("End time", "17:00");
    click("Add event");

    expect(createEvent).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Title")).toHaveFocus();
    expect(screen.getByLabelText("Title")).toHaveAccessibleDescription("Give it a title.");
    expect(screen.getByLabelText("Host")).toHaveAccessibleDescription("Choose who hosts it.");
    expect(screen.getByLabelText("Ends")).toHaveAccessibleDescription(
      "The end is before the start.",
    );
    type("Title", "GBM");
    expect(screen.queryByText("Give it a title.")).not.toBeInTheDocument();
  });

  it("does not let a custom repeat leave out its own first date", () => {
    add();
    type("Title", "GBM");
    type("Where", "DH 1212");
    type("Starts", "2027-01-14");
    type("Repeats", "custom");
    click("Tuesday");
    expect(screen.getByText(/^Every Tuesday and Thursday until/)).toBeInTheDocument();
    click("Thursday");
    click("Add event");

    expect(screen.getByRole("alert")).toHaveTextContent("The first date is a Thursday");
    expect(createEvent).not.toHaveBeenCalled();
  });

  it("keeps what was typed when adding fails", async () => {
    vi.mocked(createEvent).mockRejectedValue(new Error("500"));
    add();
    type("Title", "GBM");
    type("Where", "DH 1212");
    click("Add event");

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not add the event");
    expect(screen.getByLabelText("Title")).toHaveValue("GBM");
    expect(onClose).not.toHaveBeenCalled();
    expect(button("Add event")).toBeEnabled();
  });

  it("asks before discarding what was typed", () => {
    add();
    type("Title", "GBM");
    click("Close");
    expect(onClose).not.toHaveBeenCalled();
    click("Keep editing");
    expect(screen.getByLabelText("Title")).toHaveValue("GBM");
    click("Cancel");
    click("Discard");
    expect(onClose).toHaveBeenCalled();
  });

  it("closes at once when nothing was typed", () => {
    add();
    click("Cancel");
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps a tag that was typed but not entered", async () => {
    add();
    type("Title", "GBM");
    type("Where", "DH 1212");
    click("Description, link, tags");
    type("Registration link", "scottylabs.org/gbm");
    type("Tags", "Free food");
    fireEvent.blur(screen.getByLabelText("Tags"));
    click("Add event");

    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(created()).toMatchObject({
      event_tags: ["free food"],
      source_url: "https://scottylabs.org/gbm",
    });
  });
});

describe("Edit event", () => {
  it("changes only what was changed", async () => {
    edit({ end_datetime: "2027-01-16T00:00:00.000Z", source_url: "https://x.test/feed.ics" });
    type("Title", "Hackathon");
    click("Save");

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updated().updated_event).toEqual({
      title: "Hackathon",
      description: "",
      location: "DH 1212",
      start_datetime: "2027-01-14T23:00:00.000Z",
      end_datetime: "2027-01-16T00:00:00.000Z",
      is_all_day: false,
      event_timezone: "America/New_York",
    });
    expect(updated()).not.toHaveProperty("updated_recurrence");
  });

  it("keeps the clock time when the timezone changes", async () => {
    edit({ description: "Hi" });
    type("Time zone", "Asia/Qatar");
    click("Save");

    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated().updated_event).toMatchObject({
      start_datetime: "2027-01-14T15:00:00.000Z",
      event_timezone: "Asia/Qatar",
    });
  });

  it("removes the last tag", async () => {
    edit({}, ["exam"]);
    click("Remove exam");
    click("Save");

    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated().updated_tags).toEqual([]);
  });

  it("says that a change is for every date, and moves the pattern it shows", async () => {
    edit({ recurrence_rule: { ...weekly, by_day: ["TH"] } });
    expect(screen.getByText(/on all of its dates/)).toBeInTheDocument();
    type("First date starts", "2027-01-15");
    expect(screen.getByText("Every Friday until Apr 30")).toBeInTheDocument();
    click("Save");

    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated().updated_recurrence).toEqual({ ...weekly, by_day: ["FR"] });
  });

  it("stops an event from repeating", async () => {
    edit({ recurrence_rule: { ...weekly, by_day: ["TH"] } });
    type("Repeats", "none");
    expect(screen.getByText("Only the first date stays.")).toBeInTheDocument();
    click("Save");

    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated().updated_recurrence).toBeNull();
  });

  it("leaves alone a repeat it cannot show", async () => {
    edit({ recurrence_rule: { ...weekly, frequency: "MONTHLY", by_day: ["1TH", "3TH"] } });
    expect(screen.queryByLabelText("Repeats")).not.toBeInTheDocument();
    type("Start time", "19:00");
    click("Save");

    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(updated()).not.toHaveProperty("updated_recurrence");
  });
});
