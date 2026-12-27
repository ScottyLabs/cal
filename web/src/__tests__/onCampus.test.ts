import { describe, expect, it } from "vitest";
import {
  allDayOn,
  barsOf,
  byBuilding,
  firstOf,
  fromAddress,
  inksOf,
  isOn,
  openingAt,
  placedOn,
  ranked,
  timeAt,
  withMoment,
  within,
} from "../app/events/onCampus";
import { boxOf, CAMPUS } from "../app/components/place/drawing";
import { MAP } from "../app/utils/campusMap";
import type { Listed } from "../app/events/days";
import type { Session } from "../app/utils/session";

const DAY = "2027-01-22";
const HOUR = 60;
let id = 0;

/** "2027-01-22 19:00" and how many hours. */
function event(
  title: string,
  start: string,
  hours = 1,
  location = "",
  more: Partial<Session> = {},
) {
  const from = new Date(start.replace(" ", "T"));
  const session: Session = {
    event_id: ++id,
    day: start.slice(0, 10),
    title,
    start: from.toISOString(),
    end: new Date(from.getTime() + hours * 3_600_000).toISOString(),
    all_day: false,
    timezone: "America/New_York",
    location,
    host_id: 7,
    host: "KGB",
    kind: "event",
    repeats: null,
    going: false,
    every: false,
    ...more,
  };
  return { session } satisfies Listed;
}
const titles = (events: Listed[]) => events.map(({ session }) => session.title);

describe("what is on", () => {
  it("is what has started and has not ended", () => {
    const [talk] = placedOn([event("Talk", `${DAY} 19:00`)], DAY);
    expect(
      [18 * HOUR + 50, 19 * HOUR, 19 * HOUR + 50, 20 * HOUR].map((m) => isOn(m)(talk!)),
    ).toEqual([false, true, true, false]);
  });

  it("includes the night before and leaves out what lasts all day or for weeks", () => {
    const events = [
      event("Party", "2027-01-21 22:00", 4),
      event("Late show", `${DAY} 23:00`, 3),
      event("Yesterday", "2027-01-21 12:00"),
      event("Tomorrow", "2027-01-23 00:00"),
      event("Sale", "2027-01-04 09:00", 24 * 40),
      event("No classes", `${DAY} 00:00`, 24, "", { all_day: true }),
      event("Over", "2027-01-20 00:00", 48, "", { all_day: true }),
    ];
    expect(
      placedOn(events, DAY).map(({ session, start, end }) => [session.title, start, end]),
    ).toEqual([
      ["Party", -2 * HOUR, 2 * HOUR],
      ["Late show", 23 * HOUR, 26 * HOUR],
    ]);
    expect(titles(allDayOn(events, DAY))).toEqual(["Sale", "No classes"]);
  });

  it("shows an event that does not say when it ends for half an hour", () => {
    const [concert] = placedOn([event("Concert", `${DAY} 19:00`, 0)], DAY);
    expect(isOn(19 * HOUR + 20)(concert!)).toBe(true);
    expect(isOn(19 * HOUR + 30)(concert!)).toBe(false);
  });

  it("never guesses a building", () => {
    const at = (location: string) =>
      placedOn([event("Talk", `${DAY} 19:00`, 1, location)], DAY)[0]!.building;
    expect(at("DH 1212")).toBe("DH");
    expect(at("Wiegand Gym")).toBe("CUC");
    // Known, and not on the drawing.
    expect(at("Mellon Institute")).toBeUndefined();
    for (const unknown of [
      "",
      "TBA",
      "Room 1212",
      "Zoom",
      "See TartanConnect",
      "DH 1212 or WEH 7500",
    ]) {
      expect(at(unknown)).toBeUndefined();
    }
  });
});

describe("the time it opens at", () => {
  const now = new Date("2027-01-22T19:14");

  it("is now while something is on, in steps of ten minutes", () => {
    expect(openingAt([event("Talk", `${DAY} 19:00`)], now)).toEqual({
      day: DAY,
      minutes: 19 * HOUR + 10,
    });
  });

  it("is else the next time that something is", () => {
    const events = [
      event("Over", `${DAY} 18:00`),
      event("Sale", "2027-01-04 09:00", 24 * 40),
      event("Brunch", "2027-01-23 10:15"),
      event("Dinner", "2027-01-23 18:00"),
    ];
    expect(openingAt(events, now)).toEqual({ day: "2027-01-23", minutes: 10 * HOUR + 20 });
  });

  it("is now when nothing is coming", () => {
    expect(openingAt([], now)).toEqual({ day: DAY, minutes: 19 * HOUR + 10 });
  });
});

describe("the bars", () => {
  it("count what is on in each quarter of an hour, from 8 to midnight", () => {
    const events = placedOn(
      [event("A", `${DAY} 08:15`, 0.5), event("B", `${DAY} 08:40`, 0.25)],
      DAY,
    );
    expect(firstOf(events)).toBe(8 * HOUR);
    const bars = barsOf(events, 8 * HOUR);
    expect(bars).toHaveLength(64);
    expect(bars.slice(0, 5)).toEqual([0, 1, 2, 1, 0]);
  });

  it("begin earlier when something is on earlier", () => {
    expect(firstOf(placedOn([event("Rowing", `${DAY} 05:30`)], DAY))).toBe(5 * HOUR);
    expect(firstOf(placedOn([event("Party", "2027-01-21 22:00", 4)], DAY))).toBe(0);
  });

  it("give a time in steps of ten minutes that is on the day", () => {
    const first = 8 * HOUR;
    expect(timeAt(0.5, first)).toBe(16 * HOUR);
    expect(timeAt(0.503, first)).toBe(16 * HOUR);
    expect(timeAt(0.506, first)).toBe(16 * HOUR + 10);
    expect(timeAt(-1, first)).toBe(first);
    expect(timeAt(2, first)).toBe(23 * HOUR + 50);
    expect(within(3 * HOUR, first)).toBe(first);
  });
});

describe("the buildings", () => {
  const events = placedOn(
    [
      event("A", `${DAY} 09:00`, 1, "DH 1212"),
      event("B", `${DAY} 12:00`, 3, "TEP 1308"),
      event("C", `${DAY} 12:00`, 1, "Wean Hall 7500"),
      event("D", `${DAY} 19:00`, 1, "DH 2210"),
      event("E", `${DAY} 12:00`, 1, "Schenley Park"),
    ],
    DAY,
  );

  it("are in the order of how much is on that day", () => {
    expect(ranked(events)).toEqual(["DH", "TEP", "WEH"]);
  });

  it("have an ink of their own, as long as there are some", () => {
    expect([...inksOf(ranked(events), ["red", "blue"])]).toEqual([
      ["DH", "red"],
      ["TEP", "blue"],
    ]);
  });

  it("are listed in that order, and last what is somewhere else", () => {
    const noon = events.filter(isOn(12 * HOUR));
    expect(
      byBuilding(noon, ranked(events)).map((group) => [group.building, titles(group.events)]),
    ).toEqual([
      ["TEP", ["B"]],
      ["WEH", ["C"]],
      [undefined, ["E"]],
    ]);
  });

  it("all have room on the map", () => {
    const outside = Object.keys(MAP).filter((code) => {
      const { x, y, width, height } = boxOf(code);
      return (
        x <= CAMPUS.x ||
        y <= CAMPUS.y ||
        x + width >= CAMPUS.x + CAMPUS.width ||
        y + height >= CAMPUS.y + CAMPUS.height
      );
    });
    expect(outside).toEqual([]);
  });
});

describe("the address", () => {
  const read = (search: string) => fromAddress(new URLSearchParams(search));

  it("keeps the day and the time beside the rest", () => {
    const moment = { day: DAY, minutes: 9 * HOUR + 10 };
    const url = withMoment("https://cmucal.com/events?view=map&open=club-3", moment);
    expect(decodeURIComponent(url.search)).toBe(`?view=map&open=club-3&day=${DAY}&time=09:10`);
    expect(fromAddress(url.searchParams)).toEqual(moment);
    expect(withMoment(url.href).search).toBe("?view=map&open=club-3");
  });

  it("is now when it has no time that makes sense", () => {
    expect(read(`day=${DAY}&time=19:17`)).toEqual({ day: DAY, minutes: 19 * HOUR + 10 });
    for (const search of [
      "",
      `day=${DAY}`,
      "time=19:10",
      `day=${DAY}&time=25:00`,
      "day=2027-13-40&time=19:10",
    ]) {
      expect(read(search)).toBeUndefined();
    }
  });
});
