import { addDays, dayKey, fromKey } from "./days";
import type { Course } from "./types";

/** What the university says about a day. A break has one for each of its days. */
export type AcademicDate = {
  /** YYYY-MM-DD */
  day: string;
  name: string;
  note: string | null;
};

const MINI = /^Mini-(\d)/;
/** A mini is a section that ends in its number, like "A3". */
const MINI_SECTION = /^(?!Lec)\w+([1-6])$/;
/** These have dates of their own. */
const ELSEWHERE = /Qatar|Rwanda/;

/** Those that matter to a person with these courses: of a mini only when they take one then. */
export function datesFor(courses: Course[], dates: AcademicDate[]) {
  if (dates.length === 0) return dates;
  const taken = courses.flatMap(({ terms }) =>
    terms.flatMap(({ sections, chosen }) => sections.filter(({ name }) => chosen.includes(name))),
  );
  if (taken.length > 0 && taken.every(({ location }) => ELSEWHERE.test(location))) return [];
  const minis = new Set(taken.map(({ name }) => MINI_SECTION.exec(name)?.[1]));
  return dates.filter(({ name }) => {
    const mini = MINI.exec(name)?.[1];
    return !mini || minis.has(mini);
  });
}

/** A date, or several in a row with one name. */
export type Stretch = { name: string; from: number; to: number };

/** Where they are in these days, by index. */
export function stretchesIn(days: Date[], dates: AcademicDate[]): Stretch[] {
  const at = new Map(days.map((day, i) => [dayKey(day), i]));
  const stretches: Stretch[] = [];
  for (const { day, name } of dates) {
    const i = at.get(day);
    if (i === undefined) continue;
    const before = stretches.find((stretch) => stretch.name === name && stretch.to === i - 1);
    if (before) before.to = i;
    else stretches.push({ name, from: i, to: i });
  }
  return stretches;
}

/** Whether it was there the day before too. */
export const goesOn = ({ day, name }: AcademicDate, dates: AcademicDate[]) => {
  const before = dayKey(addDays(fromKey(day), -1));
  return dates.some((date) => date.day === before && date.name === name);
};
