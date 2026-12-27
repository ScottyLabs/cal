import { expect, it } from "vitest";
import { findOrgs, toOption } from "../app/utils/orgSearch";

const names = [
  "98-122 Student Taught Courses: Advanced Imperative Origami",
  "15-122 Principles of Imperative Computation",
  "15-150 Principles of Functional Programming",
  "Office of Student Involvement and Traditions (SIT)",
  "Women's Club",
  "05-380 Prototyping Algorithmic Experiences",
  "15-451 Algorithm Design and Analysis",
  "33-141 Physics I for Engineering Students",
  "33-142 Physics II for Engineering Students",
  "12-787 Physics-Informed Machine Learning",
  "Board Game Club",
];
const options = names.map((name, id) => toOption(id, name));
const find = (query: string) => findOrgs(options, query).map((option) => option.id);

it.each([
  ["15122", [1]],
  ["15-122", [1]],
  ["15 122", [1]],
  ["15", [1, 2, 6]],
  ["principles", [1, 2]],
  ["office", [3]],
  ["student", [0, 3, 7, 8]],
  ["imperative princ", [1]],
  ["sit", [3]],
  ["womens", [4]],
  ["algor", [6, 5]],
  ["rative", [0, 1]],
  [" ", []],
  ["chess", []],
  // "1" is the first of several, not the start of a course number.
  ["physics 1", [7]],
  ["physics ii", [8]],
  // Typos, only where nothing matches.
  ["imperitive", [0, 1]],
  ["boardgames", [10]],
  ["algoritm design", [6]],
  ["bord", []],
])("finds %j", (query, ids) => expect(find(query)).toEqual(ids));

it("ranks a name above a description", () => {
  const robotics = toOption(1, "Tartan Racing", "A robotics team");
  const club = toOption(2, "CMU Robotics Club");
  expect(findOrgs([robotics, club], "robotics")).toEqual([club, robotics]);
});
