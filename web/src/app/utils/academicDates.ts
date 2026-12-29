import { addDays, dayKey, fromKey } from "./days";
import { rangeOf } from "./plan";
import type { ClassSection, Course } from "./types";

/** What the university says about a day. A break has one for each of its days. */
export type AcademicDate = {
  /** YYYY-MM-DD */
  day: string;
  name: string;
  note: string | null;
  /** There are no classes. */
  is_off?: boolean;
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

/** They are in the two weeks after the last class. */
const FINALS_WITHIN = 14;

/** "May 3 - 10": when the university has the final exams of these sections. */
export function finalsOf(sections: Pick<ClassSection, "last_day">[], dates: AcademicDate[]) {
  const last = sections
    .map(({ last_day }) => last_day)
    .sort()
    .at(-1);
  if (!last) return undefined;
  const until = dayKey(addDays(fromKey(last), FINALS_WITHIN));
  const days = dates.filter(
    ({ day, name }) => /final exams$/i.test(name) && day >= last && day <= until,
  );
  return days[0] && rangeOf({ first_day: days[0].day, last_day: days.at(-1)!.day });
}

/** A date, or several in a row with one name. */
type Stretch = { name: string; from: number; to: number };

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

/** "Spring Break, March 8 - 12", or only the names of several: the days without classes that one of these series falls on after its first date. */
export function daysOffIn(series: string[][], dates: AcademicDate[]) {
  const later = new Set(series.flatMap((days) => days.slice(1)));
  const breaks: { name: string; days: string[] }[] = [];
  for (const { day, name, is_off } of dates) {
    if (!is_off) continue;
    const last = breaks.find(
      (other) => other.name === name && other.days.at(-1) === dayKey(addDays(fromKey(day), -1)),
    );
    if (last) last.days.push(day);
    else breaks.push({ name, days: [day] });
  }
  const found = breaks.filter(({ days }) => days.some((day) => later.has(day)));
  const [first] = found;
  if (!first) return undefined;
  const named = ({ name }: { name: string }) =>
    name === "University closed" ? "days when the university is closed" : name;
  if (found.length > 1) return new Intl.ListFormat("en-US").format([...new Set(found.map(named))]);
  return `${named(first)}, ${rangeOf({ first_day: first.days[0]!, last_day: first.days.at(-1)! })}`;
}
