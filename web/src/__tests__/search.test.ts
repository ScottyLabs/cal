import { describe, expect, it } from "vitest";
import { toFindableClub } from "../app/clubs/search";
import { toFindableEvent } from "../app/utils/event";
import { inCourse, search, searchAll, toFindable } from "../app/utils/search";
import type { Session } from "../app/utils/session";
import type { ClubListing } from "../app/utils/types";

/** By number, each with how many sections it has. */
const COURSES: [string, number][] = [
  ["07-280 Artificial Intelligence", 40],
  ["09-122 Molecular Tools", 1],
  ["12-200 Challenges", 1],
  ["12-221 Environmental Chemistry", 1],
  ["15-104 Computing for Creative Art", 1],
  ["15-122 Principles of Imperative Computation", 24],
  ["15-213 Introduction to Computer Systems", 30],
  ["15-251 Great Ideas in Theoretical Computer Science", 12],
  ["15-451 Algorithm Design and Analysis", 9],
  ["21-127 Concepts of Mathematics", 30],
  ["21-300 Basic Logic", 1],
  ["24-251 Electronics for Sensing and Actuation", 2],
  ["33-141 Physics I for Engineering Students", 8],
  ["33-142 Physics II for Engineering Students", 8],
  ["69-136 Basketball Skills", 1],
  ["69-151 Yoga", 60],
];
const courses = COURSES.map(([name, size]) => toFindable(name, name, [], size));

const club = (name: string, tags: string[] = [], about = "", words = "") =>
  toFindableClub({ name, tags, about } as unknown as ClubListing, words);
const clubs = [
  club("CMU Explorers Club", ["Sustainability"], "We like the outdoors.", "backpacking hiking"),
  club("ReFlexion", ["Music-focused"], "", "acapella singing"),
  club("Inter A Cappella Council", ["Music-focused"]),
  club("Film Club"),
  club("Tartan Productions", [], "", "films"),
  club("CMU Board Game Club", ["Gaming"]),
  club("Women's Club Basketball"),
  club("Agap\u00E9 Ministry"),
];

const event = (title: string, more: Partial<Session> = {}, words = "") =>
  toFindableEvent({ title, host: "KGB", location: "", ...more } as Session, words);
const events = [
  event("Hack Night", { location: "GHC 4401" }),
  event("Women's Basketball vs. Emory", { host: "Athletics", topics: ["Sports"] }),
  event("Chess", { location: "Doherty Hall 1211" }),
  event("Tea", { location: "See TartanConnect", place_in_text: "Highmark Center" }, "pizza"),
];

/** The start of each that it finds, best first. */
const found = (term: string) => {
  const [a, b, c] = searchAll([courses, clubs, events], term);
  return [...a, ...b.map(({ name }) => name), ...c.map(({ title }) => title)].map(
    (name) => /^\d\d-\d{3}|^.{1,12}/.exec(name)![0],
  );
};

describe("the one search", () => {
  it.each([
    // What people call a course, the largest one first, before those that begin like it.
    ["122", ["15-122", "09-122", "12-200", "12-221"]],
    ["213", ["15-213", "21-300"]],
    ["251", ["15-251", "24-251"]],
    ["15 122", ["15-122"]],
    ["15122", ["15-122"]],
    ["15-12", ["15-122"]],
    ["15-1", ["15-122", "15-104"]],
    ["art", ["15-104", "07-280"]],
    ["algor", ["15-451"]],
    // "1" is the first of several, not the start of a number.
    ["physics 1", ["33-141"]],
    ["physics ii", ["33-142"]],
    ["imperative princ", ["15-122"]],
    ["agape", ["Agap\u00E9 Minist"]],
    ["film", ["Film Club", "Tartan Produ"]],
    ["hiking", ["CMU Explorer"]],
    ["pizza", ["Tea"]],
    ["gates", ["Hack Night"]],
    ["dh 1211", ["Chess"]],
    ["doherty", ["Chess"]],
    ["highmark", ["Tea"]],
    ["tartanconnect", []],
    ["boardgame", ["CMU Board Ga"]],
    // Typos, of which two letters the wrong way round are one.
    ["imperativ", ["15-122"]],
    ["concpets", ["21-127"]],
    ["board gmaes", ["CMU Board Ga"]],
    ["baskteball", ["69-136", "Women's Club", "Women's Bask"]],
    ["acapella", ["ReFlexion", "Inter A Capp"]],
    ["bord", []],
    [" ", []],
  ])("finds %j", (term, names) => expect(found(term)).toEqual(names));

  it("puts a name before a tag, and that before a description", () => {
    const list = [
      club("The Tartan", [], "We write about music."),
      club("Tartan Tap", ["Music-focused"]),
      club("Computer Music Club"),
      club("Music Theater"),
    ];
    expect(search(list, "music").map(({ name }) => name)).toEqual([
      "Music Theater",
      "Computer Music Club",
      "Tartan Tap",
      "The Tartan",
    ]);
  });
});

it.each([
  ["21-127 R", "21-127", ["R"]],
  ["15122 lecture 2, m", "15122", ["Lec 2", "M"]],
  ["15-122 recitation", "15-122", []],
  ["15-122 principles", "15-122 principles", []],
  ["21-127", "21-127", []],
])("tells the sections from the course: %s", (typed, term, sections) => {
  expect(inCourse(typed)).toEqual({ term, sections });
});
