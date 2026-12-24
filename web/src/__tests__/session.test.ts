import { describe, expect, test } from "vitest";
import { layoutDay } from "~/app/components/calendar/placement";
import {
  isVisible,
  onSameDay,
  otherTimes,
  overlapOf,
  startOf,
  endOf,
  type Session,
  type Visibility,
  withChange,
} from "~/app/utils/session";

const PITTSBURGH = "Pittsburgh, Pennsylvania";
let id = 0;

const at = (day: number, hour: number) => new Date(2027, 1, day, 0, hour * 60).toISOString();

function session(day: number, from: number, to: number, more: Partial<Session> = {}): Session {
  return {
    event_id: ++id,
    day: `2027-02-0${day}`,
    title: "Board Games",
    start: at(day, from),
    end: at(day, to),
    all_day: false,
    timezone: "America/New_York",
    location: "CUC",
    host_id: 9,
    host: "Board Game Club",
    kind: "event",
    repeats: "weekly",
    going: false,
    every: false,
    ...more,
  };
}

const section = (name: string, day: number, from: number, more: Partial<Session> = {}) =>
  session(day, from, from + 1, {
    kind: "class",
    host_id: 1,
    host: "15-122 Principles of Imperative Computation",
    title: `15122 ${name}`,
    section: name,
    semester: "Spring_27",
    location: PITTSBURGH,
    campus: PITTSBURGH,
    ...more,
  });

const going = { going: true, every: true };
const NOW = new Date(2027, 1, 1);

describe("other times", () => {
  const mine = section("B", 5, 10, going);
  const lecture = section("Lec 1", 4, 9, going);
  const math = session(5, 13, 14, { ...going, host: "21-241 Matrices", host_id: 2 });

  test("are the other sections, first what fits, then the nearest", () => {
    const [far, near, busy] = [
      section("H", 5, 16, { location: "WEH 5310" }),
      section("C", 5, 11, { location: "GHC 4401" }),
      section("F", 5, 13),
    ];
    const doha = section("W", 5, 12, { campus: "Doha, Qatar" });

    const times = otherTimes(mine, [mine, lecture, math, busy, far, doha, near], NOW);

    expect(times.map((time) => time.sessions[0]!.section)).toEqual(["C", "H", "F"]);
    expect(times.map((time) => time.overlap?.host)).toEqual([undefined, undefined, math.host]);
  });

  test("put sections at the same time together and leave out what is over", () => {
    const all = [mine, section("C", 5, 11), section("L", 5, 11), section("A", 3, 9)];
    const times = otherTimes(mine, all, new Date(2027, 1, 4));
    expect(times.map((time) => time.sessions.map((s) => s.section))).toEqual([["C", "L"]]);
  });

  test("of a club meeting are its other dates, not its other events", () => {
    const [today, later] = [session(2, 18, 20), session(4, 18, 20)];
    const gala = session(5, 18, 20, { title: "Gala" });
    expect(otherTimes(today, [today, later, gala], NOW).map((t) => t.sessions)).toEqual([[later]]);
  });
});

test("another section does not overlap the one it would replace", () => {
  const mine = section("B", 5, 10, going);
  const other = section("C", 5, 10);
  expect(overlapOf(other, [mine, other])).toBeUndefined();
  expect(overlapOf(session(5, 10, 12), [mine, other])).toBe(mine);
});

describe("the calendar shows", () => {
  const view: Visibility = {
    lens: "courses",
    followed: new Set([1, 9]),
    hidden: new Set(),
    showHelp: true,
  };
  const mine = section("B", 5, 10, going);
  const other = section("C", 5, 11);
  const help = session(5, 14, 16, { kind: "help", host_id: 1, course_id: 1 });
  const followed = session(5, 18, 20);
  const stranger = session(5, 18, 20, { host_id: 77 });
  const all = [mine, other, help, followed, stranger];
  const shown = (change: Partial<Visibility>) =>
    all.filter((s) => isVisible(s, { ...view, ...change }));

  test("what I go to always, and what the open tab is about", () => {
    expect(shown({})).toEqual([mine, help, followed]);
    expect(shown({ showHelp: false })).toEqual([mine, followed]);
    expect(shown({ lens: "clubs" })).toEqual([mine, followed]);
    expect(shown({ lens: "events" })).toEqual([mine, followed, stranger]);
    expect(shown({ lens: { host: 1 } })).toEqual([mine, other, help]);
  });

  test("nothing of a hidden course, unless its page is open", () => {
    expect(shown({ hidden: new Set([1]) })).toEqual([followed]);
    expect(shown({ hidden: new Set([1]), lens: { host: 1 } })).toEqual([mine, other, help]);
  });

  test("the other sections around an open one", () => {
    expect(shown({ selected: mine })).toEqual([mine, other, help, followed]);
  });
});

describe("a change", () => {
  test("to one date leaves the others", () => {
    const [first, second] = [session(2, 18, 20), session(4, 18, 20)];
    const both = [first, { ...second, event_id: first.event_id }];
    const after = withChange(both, first, {
      event_id: first.event_id,
      day: first.day,
      going: true,
    });
    expect(after.map((s) => [s.going, s.every])).toEqual([
      [true, false],
      [false, false],
    ]);
  });

  test("to every date is about the whole meeting, also when each date is its own event", () => {
    const [first, second] = [session(2, 18, 20), session(4, 18, 20)];
    const after = withChange([first, second], first, { event_id: first.event_id, going: true });
    expect(after.every((s) => s.going && s.every)).toBe(true);
  });

  test("of section leaves the one chosen before, not the lecture", () => {
    const [mine, other] = [section("B", 5, 10, going), section("C", 5, 11)];
    const lecture = section("Lec 1", 4, 9, going);
    const change = { event_id: other.event_id, going: true };
    const after = withChange([mine, lecture, other], other, change);
    expect(after.filter((s) => s.going).map((s) => s.section)).toEqual(["Lec 1", "C"]);
  });
});

describe("a day", () => {
  const FRIDAY = new Date(2027, 1, 5);

  test("folds sections at the same time and keeps mine apart", () => {
    const all = [section("B", 5, 10, going), section("C", 5, 10), section("L", 5, 10)];
    const { blocks } = layoutDay(all, FRIDAY);
    expect(blocks.map((b) => b.sessions.map((s) => s.section))).toEqual([["B"], ["C", "L"]]);
    // Mine is first and wider, and together they fill the column.
    expect(blocks[0]!.left).toBe(0);
    expect(blocks[0]!.width).toBeCloseTo(0.6);
    expect(blocks[1]!.left).toBeCloseTo(0.6);
    expect(blocks[1]!.width).toBeCloseTo(0.4);
  });

  test("gives a block the room that is free beside it", () => {
    const { blocks } = layoutDay(
      [session(5, 9, 10), session(5, 12, 13), session(5, 12, 14)],
      FRIDAY,
    );
    expect(blocks.map((b) => b.width)).toEqual([1, 0.5, 0.5]);
  });

  test("puts help beside the blocks, and only where it is", () => {
    const help = { kind: "help", course_id: 1 } as const;
    const all = [
      session(5, 9, 10),
      session(5, 14, 16),
      session(5, 13, 17, help),
      session(5, 15, 18, help),
    ];
    const { blocks, rails } = layoutDay(all, FRIDAY);
    expect(rails.map((r) => r.lane)).toEqual([0, 1]);
    expect(blocks.map((b) => b.rails)).toEqual([0, 2]);
  });

  test("cuts at midnight and leaves out what has no hours", () => {
    const party = session(5, 22, 26);
    const all = [party, session(5, 0, 24, { all_day: true })];
    expect(layoutDay(all, FRIDAY).blocks).toMatchObject([{ start: 22 * 60, end: 24 * 60 }]);
    expect(layoutDay(all, new Date(2027, 1, 6)).blocks).toMatchObject([{ start: 0, end: 120 }]);
  });
});

test("an all-day event is on its own days wherever the person is", () => {
  const event = onSameDay(
    session(9, 0, 1, {
      all_day: true,
      start: "2027-02-10T05:00:00+00:00",
      end: "2027-02-12T05:00:00+00:00",
    }),
  );
  expect(startOf(event)).toEqual(new Date(2027, 1, 10));
  expect(endOf(event)).toEqual(new Date(2027, 1, 12));
});
