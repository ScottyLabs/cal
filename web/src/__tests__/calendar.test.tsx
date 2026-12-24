import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";
import Calendar from "../app/components/Calendar";
import { api } from "../app/utils/api/api";
import { Providers } from "./test-utils";

vi.mock("../app/utils/api/schedules", () => ({
  getSchedule: vi.fn().mockResolvedValue({ courses: [], clubs: [] }),
}));

const events = [
  {
    id: "1",
    title: "15122 Lec 1",
    start: new Date(2027, 0, 12, 9),
    end: new Date(2027, 0, 12, 10),
  },
];

function show(width: number) {
  window.innerWidth = width;
  render(
    <Providers>
      <Calendar events={events} />
    </Providers>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 23, 12) });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(axios, "get").mockResolvedValue({ data: [] });
  vi.spyOn(api, "get").mockResolvedValue({ data: [] });
});

it("goes from an empty week to the next event", async () => {
  show(1440);
  expect(await screen.findByText("Nothing this week.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "15122 Lec 1, Tue, Jan 12" }));

  expect(await screen.findByText("9:00 - 10:00 AM")).toBeInTheDocument();
  expect(screen.getByRole("heading")).toHaveTextContent("January 2027");
  expect(screen.queryByText("Nothing this week.")).not.toBeInTheDocument();
});

it("starts the columns of a month on Sunday", async () => {
  show(1440);
  fireEvent.click(await screen.findByRole("button", { name: "Month" }));
  const headers = [...document.querySelectorAll(".fc-col-header-cell")];
  expect(headers.map((header) => header.textContent)).toEqual([
    "Sun",
    "Mon",
    "Tue",
    "Wed",
    "Thu",
    "Fri",
    "Sat",
  ]);
});

it("shows one day and moves by week on phones", async () => {
  show(390);
  expect(await screen.findByText("Nothing today.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Week" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Next week" }));
  expect(screen.getByRole("button", { name: "Wed, Dec 30" })).toHaveAttribute(
    "aria-current",
    "date",
  );
});
