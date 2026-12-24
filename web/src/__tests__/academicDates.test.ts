import { expect, it } from "vitest";
import { datesFor, stretchesIn } from "../app/utils/academicDates";
import { daysFrom, fromKey } from "../app/utils/days";
import type { Course } from "../app/utils/types";

const date = (day: string, name: string) => ({ day, name, note: null });
const DATES = [
  date("2027-02-01", "Add deadline"),
  date("2027-02-10", "Mini-3 drop deadline"),
  date("2027-04-07", "Mini-4 drop deadline"),
];

/** A course with sections A and A3, where one is chosen. */
const course = (chosen: string[], location = "Pittsburgh, Pennsylvania") =>
  ({
    terms: [{ sections: ["A", "A3", "Lec 3"].map((name) => ({ name, location })), chosen }],
  }) as unknown as Course;
const names = (...courses: Course[]) => datesFor(courses, DATES).map(({ name }) => name);

it("has the dates of a mini only for someone who takes one then", () => {
  expect(names()).toEqual(["Add deadline"]);
  expect(names(course([]))).toEqual(["Add deadline"]);
  expect(names(course(["A", "Lec 3"]))).toEqual(["Add deadline"]);
  expect(names(course(["A"]), course(["A3"]))).toEqual(["Add deadline", "Mini-3 drop deadline"]);
});

it("has nothing for campuses with a calendar of their own", () => {
  expect(names(course(["A"], "Doha, Qatar"))).toEqual([]);
  expect(names(course(["A"], "Doha, Qatar"), course(["A"]))).toEqual(["Add deadline"]);
});

it("joins days in a row, within what is shown", () => {
  const days = daysFrom(fromKey("2027-04-18"), 7);
  const finals = ["17", "18", "19", "21"].map((day) => date(`2027-04-${day}`, "Final exams"));
  expect(stretchesIn(days, [...finals, date("2027-04-20", "Reading day")])).toEqual([
    { name: "Final exams", from: 0, to: 1 },
    { name: "Final exams", from: 3, to: 3 },
    { name: "Reading day", from: 2, to: 2 },
  ]);
});
