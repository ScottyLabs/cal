import { describe, expect, test } from "vitest";
import { agendaOf } from "~/app/components/calendar/agenda";
import { fitting, freeOn, wholly } from "~/app/components/calendar/free";
import { layoutDay } from "~/app/components/calendar/placement";
import { keyOf, type Session } from "~/app/utils/session";

const FRIDAY = new Date(2027, 1, 5);
const MONDAY = new Date(2027, 1, 1);
let id = 0;

const at = (hour: number, day = 5) => new Date(2027, 1, day, 0, hour * 60).toISOString();

/** Friday, February 5, in hours. */
function session(from: number, to: number, more: Partial<Session> = {}): Session {
  return {
    event_id: ++id,
    day: "2027-02-05",
    title: `Event ${id}`,
    start: at(from),
    end: at(to),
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
const going = { going: true, every: true };
const course = { host_id: 1, host: "15-122 Principles of Imperative Computation" };
const section = (name: string, from: number, more: Partial<Session> = {}) =>
  session(from, from + 1, { ...course, kind: "class", section: name, semester: "S27", ...more });
const help = (from: number, to: number, more: Partial<Session> = {}) =>
  session(from, to, {
    ...course,
    kind: "help",
    course_id: 1,
    title: "15-122 Office Hours",
    ...more,
  });

const titles = (sessions: Session[]) => sessions.map(({ title }) => title);
const hours = (minutes: number) => minutes / 60;

describe("the blocks of a day", () => {
  const layout = (sessions: Session[], options: { most?: number; host?: number } = {}) =>
    layoutDay(sessions, FRIDAY, { most: 3, ...options });

  test("are as wide as each other when there are two", () => {
    const { blocks } = layout([section("B", 10, going), section("C", 10)]);
    expect(blocks.map((b) => [b.left, b.width])).toEqual([
      [0, 0.5],
      [0.5, 0.5],
    ]);
  });

  test("are one for sections at the same time, apart from mine, which gets the most room", () => {
    const { blocks } = layout([
      section("C", 10),
      section("L", 10),
      section("B", 10, going),
      section("Lec 1", 10),
    ]);
    expect(blocks.map((b) => b.sessions.map((s) => s.section))).toEqual([
      ["B"],
      ["C", "L"],
      ["Lec 1"],
    ]);
    expect(blocks.map((b) => [b.left, b.width])).toEqual([
      [0, 0.5],
      [0.5, 0.25],
      [0.75, 0.25],
    ]);
  });

  test("open my own section among several, also when I skip it", () => {
    const { blocks } = layout([section("A", 10), section("B", 10, { every: true })]);
    expect(blocks.map((b) => b.sessions.map((s) => s.section))).toEqual([["B", "A"]]);
  });

  test("take the room that is free beside them", () => {
    const { blocks } = layout([session(9, 10), session(12, 13), session(12, 14)]);
    expect(blocks.map((b) => b.width)).toEqual([1, 0.5, 0.5]);
  });

  test("never squeeze what I go to: the rest is counted", () => {
    const mine = session(18, 20, going);
    const open = [18, 18, 18.5, 19, 19].map((from) => session(from, 21));
    const { blocks } = layout([...open, mine]);
    expect(blocks.map((b) => [b.sessions.length, !!b.isMore])).toEqual([
      [1, false],
      [1, false],
      [4, true],
    ]);
    expect(blocks[0]).toMatchObject({ sessions: [mine], left: 0, width: 0.5 });
    expect(layout([...open, mine], { most: 8 }).blocks).toHaveLength(6);
  });

  test("of the open club come before the others", () => {
    const theirs = session(18.5, 20, { host_id: 7 });
    const all = [session(18, 21), session(18, 21), session(18, 21), theirs];
    const shown = layout(all, { host: 7 }).blocks.filter((b) => !b.isMore);
    expect(shown.map((b) => b.sessions[0])).toContain(theirs);
  });

  test("are cut at midnight, and leave out what has no hours", () => {
    const all = [session(22, 26), session(0, 24, { all_day: true })];
    expect(layout(all).blocks).toMatchObject([{ start: 22 * 60, end: 24 * 60 }]);
    const saturday = layoutDay(all, new Date(2027, 1, 6), { most: 3 });
    expect(saturday.blocks).toMatchObject([{ start: 0, end: 120 }]);
  });

  test("make room for office hours, only where they are", () => {
    const { blocks, brackets } = layout([
      session(9, 10),
      session(14, 16),
      help(13, 17),
      help(15, 18, { course_id: 2 }),
    ]);
    expect(blocks.map((b) => b.lanes)).toEqual([0, 2]);
    expect(brackets.map((b) => b.lane)).toEqual([0, 1]);
  });
});

describe("office hours", () => {
  const all = [help(13, 15), help(14, 17), help(19, 20), help(14, 16, { course_id: 2 })];
  const spans = (host?: number) =>
    layoutDay(all, FRIDAY, { most: 3, host }).brackets.map((b) => [
      hours(b.start),
      hours(b.end),
      b.sessions.length,
    ]);

  test("of a course that overlap are one bracket, until the course is open", () => {
    expect(spans()).toEqual([
      [13, 17, 2],
      [14, 16, 1],
      [19, 20, 1],
    ]);
    expect(spans(1)).toHaveLength(4);
  });

  test("I go to are a block, and so are those that are open", () => {
    const count = (session: Session, selected?: string) => {
      const { blocks, brackets } = layoutDay([session], FRIDAY, { most: 3, selected });
      return [blocks.length, brackets.length];
    };
    const open = help(13, 15);
    expect(count(open)).toEqual([0, 1]);
    expect(count(open, keyOf(open))).toEqual([1, 0]);
    expect(count(help(13, 15, going))).toEqual([1, 0]);
  });

  test("have their name where nothing else is, or nowhere", () => {
    const label = (...others: Session[]) =>
      layoutDay([help(13, 15), ...others], FRIDAY, { most: 3 }).brackets.map((b) => b.label);
    expect(label()).toEqual([{ at: 0, clears: 1 }]);
    expect(label(session(12.5, 14))).toEqual([{ at: 60, clears: 1 }]);
    expect(label(session(12, 16))).toEqual([undefined]);
    // The second is under the first, and the first clears both brackets.
    expect(label(help(13, 15, { course_id: 2 }))).toEqual([
      { at: 0, clears: 2 },
      { at: 18, clears: 1 },
    ]);
  });
});

describe("free time", () => {
  const free = (sessions: Session[], now = MONDAY) =>
    freeOn(sessions, FRIDAY, now).map(({ start, end }) => [hours(start), hours(end)]);

  test("is between what I go to, from 8 to 11", () => {
    const all = [
      session(13, 14, going),
      session(9, 11, going),
      session(10, 10.5, going),
      session(11.25, 12, { ...going, kind: "own" }),
      session(16, 17),
      session(0, 24, { ...going, all_day: true }),
    ];
    expect(free(all)).toEqual([
      [8, 9],
      [12, 13],
      [14, 23],
    ]);
  });

  test("starts now, and is over when the day is", () => {
    expect(free([session(13, 14, going)], new Date(2027, 1, 5, 12, 7))).toEqual([
      [12.25, 13],
      [14, 23],
    ]);
    expect(free([], new Date(2027, 1, 6, 0, 1))).toEqual([]);
  });

  test("ends with something that began the day before", () => {
    const party = session(0, 0, { ...going, start: at(22, 4), end: at(9) });
    expect(free([party])).toEqual([[9, 23]]);
  });

  const fits = (sessions: Session[]) =>
    fitting(sessions, FRIDAY, { start: 12 * 60, end: 14 * 60 }, new Set([1]));

  test("fits events that start in it, or are still on without being in the way", () => {
    const mine = [session(11, 12, going), session(14, 15, going)];
    const whole = session(12, 13);
    const late = session(13, 14.5);
    const before = session(11.5, 13);
    const wayBefore = session(8, 11.5);
    expect(titles(fits([...mine, late, whole, before, wayBefore, session(16, 17)]))).toEqual(
      titles([whole, late]),
    );
    expect(titles(fits([whole, before]))).toEqual(titles([before, whole]));
    // To say how many fit, what overlaps the next class does not count.
    const all = [...mine, late, whole, help(12, 14)];
    expect(wholly(fits(all), all)).toEqual([whole]);
  });

  test("fits help to drop in to for half an hour, only of what I follow", () => {
    const dropIn = help(13.5, 18);
    const tooShort = help(13.75, 18);
    expect(fits([dropIn, tooShort, help(12, 14, { course_id: 2 })])).toEqual([dropIn]);
  });

  test("fits one of the sections at a time, of the kind and campus I could be in", () => {
    const here = { campus: "Pittsburgh, Pennsylvania" };
    const mine = section("B", 9, { ...going, ...here });
    const other = section("C", 12, here);
    const all = [
      mine,
      other,
      section("L", 12, here),
      section("D", 13.5, here),
      section("Lec 1", 12, here),
      section("W", 13, { campus: "Doha, Qatar" }),
    ];
    expect(fits(all)).toEqual([other]);
  });
});

describe("the list of a day", () => {
  const followed = new Set([1, 9]);
  const mine = section("Lec 2", 11, going);
  const later = session(15, 16, going);
  const over = session(8, 9);
  const onNow = session(9, 12, { host_id: 77 });
  const inClass = session(11.5, 13);
  const all = [
    later,
    mine,
    over,
    onNow,
    inClass,
    section("C", 13),
    help(13, 14),
    help(13, 14, { course_id: 2 }),
  ];
  const summary = (now: Date, sessions = all) => {
    const agenda = agendaOf(sessions, FRIDAY, { now, followed });
    const say = (entries: typeof agenda.coming) =>
      entries.map((entry) =>
        entry.kind === "free"
          ? `free ${hours(entry.start)}-${hours(entry.end)}`
          : entry.sessions[0]!.event_id,
      );
    return { ...agenda, underWay: say(agenda.underWay), coming: say(agenda.coming) };
  };

  test("today leaves out what is over, and says what is next and in how long", () => {
    const today = summary(new Date(2027, 1, 5, 10, 12));
    expect(today.underWay).toEqual([onNow.event_id]);
    expect(today.coming).toEqual([
      "free 10.25-11",
      mine.event_id,
      inClass.event_id,
      "free 12-15",
      all[6]!.event_id,
      later.event_id,
      "free 16-23",
    ]);
    expect(today.next).toEqual({ session: mine, minutes: 48 });
  });

  test("leaves out what is on another campus, but not what is theirs", () => {
    const far = { is_far: true };
    const theirs = [session(9, 10, { ...far, ...going }), session(11, 12, { ...far, host_id: 1 })];
    const { coming } = summary(MONDAY, [session(8, 9, { ...far, host_id: 77 }), ...theirs]);
    expect(coming.filter((entry) => typeof entry === "number")).toEqual(
      theirs.map(({ event_id }) => event_id),
    );
  });

  test("another day has all of it and no next", () => {
    const { underWay, coming, next } = summary(MONDAY);
    expect(underWay).toEqual([]);
    expect(coming).toContain(over.event_id);
    expect(next).toBeUndefined();
  });

  test("says when the walk between two things I go to is too long", () => {
    const walks = { DH: { TEP: 900, WEH: 160 }, TEP: { DH: 900, WEH: 1000 } };
    const inTime = (from: number, to: number, location: string, more: Partial<Session> = {}) =>
      session(from, to, { ...going, location, ...more });
    const farIn = (sessions: Session[], now = MONDAY) => {
      const { underWay, coming } = agendaOf(sessions, FRIDAY, { now, followed, walks });
      return [...underWay, ...coming].flatMap((entry) =>
        entry.kind === "session" && entry.far
          ? [[entry.sessions[0]!.location, entry.far.minutes, entry.far.gap]]
          : [],
      );
    };
    const first = inTime(9.5, 10 + 50 / 60, "DH 2210");
    const second = inTime(11, 12, "TEP 1403");
    expect(farIn([first, second, inTime(14, 15, "WEH 5316")])).toEqual([["TEP 1403", 12, 10]]);

    // Enough time, no distance, no place, the same building, and what I do not go to.
    expect(farIn([first, inTime(11.25, 12, "TEP 1403")])).toEqual([]);
    expect(farIn([first, inTime(11, 12, "GHC 4401")])).toEqual([]);
    expect(farIn([first, inTime(11, 12, "Zoom")])).toEqual([]);
    expect(farIn([first, inTime(11, 12, "DH 1212")])).toEqual([]);
    expect(farIn([first, { ...second, going: false }])).toEqual([]);
    expect(farIn([{ ...first, going: false }, second])).toEqual([]);
    // What is still on in between is where I am, and office hours can be left at any time.
    expect(farIn([first, inTime(10, 11, "Zoom"), second])).toEqual([]);
    expect(farIn([{ ...first, kind: "help", course_id: 1 }, second])).toEqual([]);
    // Today, once the first is over.
    expect(farIn([first, second], new Date(2027, 1, 5, 10, 40))).toHaveLength(1);
    expect(farIn([first, second], new Date(2027, 1, 5, 10, 55))).toEqual([]);
  });

  test("says what something would overlap, and of two things I go to only at the later one", () => {
    const clash = session(11, 11.5, going);
    const { coming } = agendaOf([clash, ...all], FRIDAY, { now: MONDAY, followed });
    const overlaps = coming.flatMap((e) =>
      e.kind === "session" && e.overlap ? [[e.sessions[0], e.overlap]] : [],
    );
    expect(overlaps).toEqual([
      [onNow, clash],
      [mine, clash],
      [inClass, mine],
    ]);
  });
});
