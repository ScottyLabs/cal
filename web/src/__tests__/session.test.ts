import { describe, expect, test } from "vitest";
import {
  isSkipped,
  isVisible,
  nameOf,
  onSameDay,
  otherTimes,
  overlapOf,
  startOf,
  endOf,
  titleOf,
  type Session,
  type Visibility,
  withChange,
} from "~/app/utils/session";
import { fullName } from "~/app/components/calendar/names";
import { sectionName } from "~/app/utils/sections";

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

test("office hours that someone goes to are no clash, and hide none", () => {
  const help = session(2, 17, 20, { kind: "help", going: true, host_id: 1, course_id: 1 });
  const lecture = session(2, 19, 20, { going: true, host_id: 2 });
  const polo = session(2, 19, 21, { host_id: 3 });
  expect(overlapOf(polo, [help, lecture, polo])).toBe(lecture);
  expect(overlapOf(session(2, 18, 19, { host_id: 4 }), [help, lecture])).toBeUndefined();
});

test("something without an end is in the way for an hour", () => {
  const opera = session(5, 19, 19);
  const during = [19, 19.5].map((from) => session(5, from, 21, { ...going, host_id: 3 }));
  for (const other of during) expect(overlapOf(opera, [other])).toBe(other);
  expect(overlapOf(opera, [session(5, 20, 21, { ...going, host_id: 3 })])).toBeUndefined();
});

test("another section does not overlap the one it would replace", () => {
  const mine = section("B", 5, 10, going);
  const other = section("C", 5, 10);
  expect(overlapOf(other, [mine, other])).toBeUndefined();
  expect(overlapOf(session(5, 10, 12), [mine, other])).toBe(mine);
});

describe("the calendar shows", () => {
  const view: Visibility = { followed: new Set([1, 9]) };
  const mine = section("B", 5, 10, going);
  const other = section("C", 5, 11);
  const help = session(5, 14, 16, { kind: "help", host_id: 1, course_id: 1 });
  const followed = session(5, 18, 20);
  const stranger = session(5, 18, 20, { host_id: 77 });
  const all = [mine, other, help, followed, stranger];
  const shown = (change: Partial<Visibility>) =>
    all.filter((s) => isVisible(s, { ...view, ...change }));

  test("what I go to, and what is open to me from what I follow", () => {
    expect(shown({})).toEqual([mine, help, followed]);
    expect(shown({ followed: new Set() })).toEqual([mine]);
  });

  test("what I wait for, wherever it is from", () => {
    expect(isVisible({ ...stranger, waiting: true }, view)).toBe(true);
  });

  test("what I skip once, but not what I left for another section that week", () => {
    const skipped = { ...mine, going: false };
    const extra = { ...other, going: true };
    expect(isSkipped(mine, all)).toBe(false);
    expect(isSkipped(skipped, [skipped, other])).toBe(true);
    expect(isSkipped(skipped, [skipped, extra])).toBe(false);
    expect(isSkipped(skipped, [skipped, section("C", 12, 11, { going: true })])).toBe(true);
  });

  test("no sections on another campus than their own", () => {
    const doha = { ...other, campus: "Doha, Qatar" };
    const open = { ...view, host: 1, campuses: new Set([mine.campus]) };
    expect(isVisible(doha, open)).toBe(false);
    expect(isVisible(other, open)).toBe(true);
  });

  test("what two hosts hold, for who follows or opens either of them", () => {
    const both = { ...stranger, cohost: { id: 78, name: "Origami Club" } };
    for (const id of [77, 78]) {
      expect(isVisible(both, { ...view, followed: new Set([id]) })).toBe(true);
      expect(isVisible(both, { ...view, host: id })).toBe(true);
    }
    expect(isVisible(both, view)).toBe(false);
  });

  test("everything of the course or club that is open", () => {
    expect(shown({ host: 1 })).toEqual([mine, other, help, followed]);
    expect(shown({ host: 77 })).toEqual([mine, help, followed, stranger]);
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

  test("to an event that is full is for the waitlist, until I leave it", () => {
    const full = session(2, 18, 20, { repeats: null });
    const change = { event_id: full.event_id, day: full.day, going: true };
    const [after] = withChange([full], full, change, true);
    expect(after).toMatchObject({ going: false, waiting: true });
    expect(withChange([after!], after!, { ...change, going: false })[0]).toMatchObject({
      going: false,
      waiting: false,
    });
  });

  test("of section leaves the one chosen before, not the lecture", () => {
    const [mine, other] = [section("B", 5, 10, going), section("C", 5, 11)];
    const lecture = section("Lec 1", 4, 9, going);
    const change = { event_id: other.event_id, going: true };
    const after = withChange([mine, lecture, other], other, change);
    expect(after.filter((s) => s.going).map((s) => s.section)).toEqual(["Lec 1", "C"]);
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

describe("a final exam", () => {
  const exam = section("Final exam", 3, 13, { repeats: null, title: "15122 Final exam Lec 1" });
  const mine = { ...exam, ...going };
  const other = section("Final exam", 3, 13, { repeats: null, title: "15122 Final exam Lec 2" });
  const recitation = section("A", 3, 13);
  const math = section("Final exam", 3, 13, { ...going, host: "21-241 Matrices", host_id: 2 });

  test("is called one everywhere", () => {
    expect([titleOf(exam), nameOf(exam)]).toEqual(["15-122 Final exam", "15-122 Final exam"]);
    expect(nameOf(recitation)).toBe("15-122");
    expect(fullName([exam, other])).toBe("15-122 Final exam");
    expect(fullName([recitation, section("B", 3, 13)])).toBe("15-122 A, B");
    expect(sectionName("Final exam", true)).toBe("Final exam");
  });

  test("is not another time for a section, or for the exam of another one", () => {
    expect(otherTimes(mine, [mine, other, recitation], NOW)).toEqual([]);
    expect(otherTimes(recitation, [mine, other, recitation], NOW)).toEqual([]);
  });

  test("overlaps another one like anything else", () => {
    expect(overlapOf(mine, [mine, math])).toBe(math);
  });

  test("of another section is only there while the course is open", () => {
    const view = { followed: new Set([1]), campuses: new Set([PITTSBURGH]) };
    expect(isVisible(mine, view)).toBe(true);
    expect(isVisible(other, { ...view, selected: mine })).toBe(false);
    expect(isVisible(other, { ...view, host: 1 })).toBe(true);
  });

  test("can be left without leaving the class", () => {
    const lecture = section("A", 3, 9, going);
    const change = { event_id: mine.event_id, day: mine.day, going: false };
    expect(withChange([mine, lecture, other], mine, change).map((s) => s.going)).toEqual([
      false,
      true,
      false,
    ]);
    // Another section says nothing about it until the calendar is loaded again.
    const choice = { event_id: recitation.event_id, going: true };
    expect(withChange([mine, recitation], recitation, choice)[0]).toEqual(mine);
  });
});
