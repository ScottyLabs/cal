import { describe, expect, it } from "vitest";
import { PAPERS, weekOf } from "@components/week/weekPoster";
import { contrast, onPaper, PALETTE, textOn } from "../app/utils/orgColors";
import type { Session } from "../app/utils/session";

const days = Array.from({ length: 7 }, (_, i) => new Date(2027, 0, 31 + i));
let id = 0;
const session = (day: number, from: string, to: string, more: Partial<Session>): Session => ({
  event_id: ++id,
  day: `2027-02-0${day}`,
  title: "GBM",
  start: `2027-02-0${day}T${from}:00`,
  end: `2027-02-0${day}T${to}:00`,
  all_day: false,
  timezone: "America/New_York",
  location: "",
  host_id: 7,
  host: "KGB",
  kind: "event",
  repeats: null,
  going: true,
  every: false,
  ...more,
});
const lecture = {
  kind: "class",
  host_id: 1,
  host: "15-122 Imperative",
  section: "Lec 1",
  location: "GHC 4401",
  every: true,
} as const;

describe("the poster of a week", () => {
  it("has what the person goes to, by day", () => {
    const week = weekOf(
      days,
      [
        session(2, "11:00", "12:20", lecture),
        session(4, "11:00", "12:20", lecture),
        session(4, "12:00", "13:00", {}),
      ],
      true,
    );
    expect(week.days.map(({ name }) => name)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri"]);
    expect(week.days[1]!.blocks).toEqual([
      { start: 660, end: 740, name: "15-122", place: "GHC 4401", host: 1, lane: 0, lanes: 1 },
    ]);
    expect(week.days[3]!.blocks).toMatchObject([
      { name: "15-122", host: 1, lane: 0, lanes: 2 },
      { name: "KGB", host: 7, lane: 1, lanes: 2 },
    ]);
    expect([week.from, week.to]).toEqual([540, 1020]);
    expect(week.courses).toEqual([{ number: "15-122", name: "Imperative", host: 1 }]);
    // Twice 80 minutes.
    expect(week.buildings).toEqual([{ place: "GHC 4401", host: 1, minutes: 160 }]);
  });

  it("has their own section in a week when they go to another one", () => {
    const sessions = [
      session(2, "11:00", "12:20", { ...lecture, going: false }),
      session(2, "14:00", "15:20", { ...lecture, section: "Lec 2", every: false }),
    ];
    const { days: drawn } = weekOf(days, sessions, true);
    expect(drawn.flatMap(({ blocks }) => blocks)).toMatchObject([{ start: 660 }]);
  });

  it("begins on Sunday, and calls what someone holds by its own name and not by theirs", () => {
    const dinner = { title: "Dinner", host: "Jamie Park", is_personal: true };
    const sunday = { day: "2027-01-31", start: "2027-01-31T18:00:00", end: "2027-01-31T19:00:00" };
    const { days: drawn } = weekOf(
      days,
      [session(1, "18:00", "19:00", { ...dinner, ...sunday })],
      true,
    );
    expect(drawn[0]).toMatchObject({ name: "Sun", blocks: [{ name: "Dinner" }] });
  });

  it("leaves out what is private, open or not at a time, and clubs when asked", () => {
    const sessions = [
      session(2, "18:00", "19:00", { kind: "own", title: "Doctor" }),
      session(2, "18:00", "19:00", { going: false }),
      session(2, "17:00", "20:00", { kind: "help", course_id: 1 }),
      session(2, "00:00", "23:59", { all_day: true }),
      session(6, "19:00", "21:30", {}),
    ];
    const all = weekOf(days, sessions, true);
    expect(all.days.flatMap(({ blocks }) => blocks)).toHaveLength(1);
    // A weekend is there when something is on it, and the hours reach as far as the last thing.
    expect(all.days.at(-1)!.name).toBe("Sat");
    expect(all.to).toBe(22 * 60);
    expect(weekOf(days, sessions, false).days.flatMap(({ blocks }) => blocks)).toEqual([]);
  });
});

it.each(PAPERS)("can be read on %s, in the color of every course", (paper, text) => {
  expect(contrast(paper, text)).toBeGreaterThan(4.5);
  for (const color of PALETTE) {
    const shown = onPaper(color, paper);
    expect(contrast(shown, textOn(shown))).toBeGreaterThan(4.5);
    expect(contrast(shown, paper)).toBeGreaterThan(1.8);
  }
});
