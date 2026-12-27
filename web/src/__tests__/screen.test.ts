import { expect, it } from "vitest";
import { MAP } from "../app/screen/campusMap";
import { nextRows } from "../app/screen/next";
import { BUILDINGS } from "../app/utils/buildings";
import type { NextEvent } from "../app/utils/api/events";

const NOW = new Date(2027, 1, 2, 17, 5);
let id = 0;
const event = (title: string, from: number, more: Partial<NextEvent> = {}): NextEvent => ({
  id: ++id,
  title,
  start: new Date(2027, 1, 2, from).toISOString(),
  end: new Date(2027, 1, 2, from + 2).toISOString(),
  location: "Posner Hall",
  host: "KGB",
  is_help: false,
  ...more,
});
const help = (number: string, from: number) =>
  event("Office Hours", from, { is_help: true, host: `${number} Course`, location: "WEH 6215" });

it("says when and where, and which building to light up", () => {
  const rows = nextRows([help("21-241", 16), event("GBM", 18), event("Late", 26)], NOW);
  expect(rows.map(({ key: _key, ...row }) => row)).toEqual([
    {
      time: "Now",
      title: "21-241",
      about: "Office hours",
      place: "WEH 6215",
      building: "WEH",
      when: "until 6 PM",
    },
    {
      time: "6",
      title: "GBM",
      about: "KGB",
      place: "Posner Hall",
      building: "POS",
      when: "in 55 min",
    },
    expect.objectContaining({ time: "2", title: "Late", when: "Tomorrow, 2 AM" }),
  ]);
});

it("leaves out what nobody can walk to, what is over, and what is there already", () => {
  const events = [
    event("Over", 10),
    event("Online", 18, { location: "Zoom" }),
    event("Somewhere", 18, { location: "See TartanConnect" }),
    event("GBM", 18),
    event("GBM", 20),
  ];
  // Where is not known, but it is on.
  expect(nextRows(events, NOW).map(({ title }) => title)).toEqual(["GBM", "Somewhere"]);
  expect(nextRows(events, NOW).map(({ place }) => place)).toEqual(["Posner Hall", ""]);
  const many = ["A", "B", "C", "D", "E", "F", "G"].map((title) => event(title, 19));
  expect(nextRows([...events, ...many], NOW).map(({ title }) => title)).not.toContain("Somewhere");
});

it("has room for clubs beside many office hours, and for more of those on a quiet day", () => {
  const hours = ["15-122", "21-241", "33-141", "76-101", "15-213", "36-200", "09-105", "73-102"];
  const all = hours.map((number) => help(number, 17));
  const titles = (events: NextEvent[]) => nextRows(events, NOW).map(({ title }) => title);
  expect(titles([...all, ...["A", "B", "C", "D"].map((t) => event(t, 18))])).toEqual([
    "15-122",
    "21-241",
    "33-141",
    "A",
    "B",
    "C",
    "D",
  ]);
  expect(titles(all)).toHaveLength(7);
});

it("knows the buildings of the map", () => {
  const unknown = Object.keys(MAP).filter((code) => !(code in BUILDINGS));
  // Only those that events are never in.
  expect(unknown.length).toBeLessThan(8);
});
