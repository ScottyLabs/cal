import { shortName } from "./api/organizations";
import { campusNow } from "./clock";
import { addDays, dayKey, fromKey, startOfWeek } from "./days";
import { groupBy } from "./helpers";
import { EXAM } from "./session";
import type { ClassSection, Course, CourseTerm } from "./types";

/** "Spring_27" -> "Spring 2027", "Summer1_27" -> "Summer 1 2027". */
export const semesterName = (semester: string) =>
  semester.replace(/(\d?)_/, (_, session) => (session ? ` ${session} 20` : " 20"));

export const isLecture = (name: string) => name.startsWith("Lec");

/** "Lecture 2", "Recitation B" where the course has lectures too, "Section F" where it does not. A final exam is only that. */
export function sectionName(name: string, hasLectures: boolean) {
  if (name === EXAM) return name;
  if (isLecture(name)) return name.replace("Lec", "Lecture");
  return `${hasLectures ? "Recitation" : "Section"} ${name}`;
}

/** For a section that exists, and whose time is not known yet. */
export const timeTba = ({ meetings }: ClassSection) => (meetings.length === 0 ? " (time TBA)" : "");

export const haveLectures = (sections: ClassSection[]) =>
  sections.some(({ is_lecture }) => is_lecture);

/** The lectures and sections of each campus. `choosable` leaves out a lecture that everyone there has. */
export function byCampus(sections: ClassSection[]) {
  return groupBy(sections, (section) => section.location).map((onCampus) => {
    const lectures = onCampus.filter((section) => section.is_lecture);
    const others = onCampus.filter((section) => !section.is_lecture);
    const shared = lectures.length === 1 && others.length > 0;
    return {
      name: onCampus[0]!.location.split(",")[0]!,
      lectures,
      others,
      choosable: shared ? others : onCampus,
    };
  });
}

/** Whether a student has something to choose, in which semester or in which section. */
export const hasChoice = (terms: CourseTerm[]) =>
  terms.length > 1 ||
  terms.some(({ sections }) => byCampus(sections).flatMap(({ choosable }) => choosable).length > 1);

/** A semester once this section is chosen, which takes the place of the one of its kind. Null when the course is not taken then. As in schedule_sections.py of the API. */
export function withSection(term: CourseTerm, name: string | null): CourseTerm {
  const picked = term.sections.find((section) => section.name === name);
  if (!picked) return { ...term, chosen: [], needs: null, missing: [] };
  const others = term.sections.filter(
    ({ location, is_lecture }) => location === picked.location && is_lecture !== picked.is_lecture,
  );
  // What there is only one of needs no choice.
  const other = others.length === 1 ? others[0] : others.find((o) => term.chosen.includes(o.name));
  const kind = picked.is_lecture ? "section" : "lecture";
  return {
    ...term,
    chosen: term.sections.filter((one) => one === picked || one === other).map(({ name }) => name),
    needs: others.length > 0 && !other ? kind : null,
    missing: [],
  };
}

export const isUndecided = ({ terms }: Course) => terms.some(({ needs }) => needs);

/** What is left to choose: "lecture", or "section" while that is all of them. */
const missingKind = ({ needs, chosen }: Pick<CourseTerm, "needs" | "chosen">) =>
  needs === "section" && chosen.some(isLecture) ? "recitation" : needs;

/** What of a course is not on the calendar until they choose: all of it, or "the 21-127 recitation". */
export function leftOut({ name, terms }: Course) {
  const number = shortName(name);
  const term = terms.find(({ needs, chosen }) => needs && chosen.length > 0);
  return term ? `the ${number} ${missingKind(term)}` : number;
}

/** "L2" for "Lec 2" and "A,B" for "A, B", where there is no room for more. */
export const shortSection = (names: string) =>
  names.replaceAll(/\bLec ?/g, "L").replaceAll(", ", ",");

/** "Choose your lecture", said wherever a course has its sections. */
export const askFor = (term: Pick<CourseTerm, "needs" | "chosen">) =>
  `Choose your ${missingKind(term)}`;

/** "Lecture 2, Recitation B", or what is left to choose. */
export function choiceOf({ terms }: Course) {
  if (terms.length === 0) return "Not offered this semester";
  const term = terms.find(({ chosen, needs }) => needs || chosen.length > 0);
  if (!term) return "Classes hidden";
  return term.needs
    ? askFor(term)
    : term.sections
        .filter(({ name }) => term.chosen.includes(name))
        .map((section) => sectionName(section.name, haveLectures(term.sections)) + timeTba(section))
        .join(", ");
}

/** The sections that the person is in. */
const ownSections = (courses: Course[]) =>
  courses.flatMap(({ terms }) =>
    terms.flatMap(({ sections, chosen }) => sections.filter(({ name }) => chosen.includes(name))),
  );

const firstOf = (sections: ClassSection[]) => sections.map(({ first_day }) => first_day).sort()[0];

/** The first day (YYYY-MM-DD) with one of their classes. */
export const firstDayOf = (courses: Course[]) => firstOf(ownSections(courses));

/** The Sunday of the first week after that of `sunday` that has classes of theirs. */
export function nextWeekOf(courses: Course[], sunday: Date) {
  const next = addDays(sunday, 7);
  const first = firstOf(ownSections(courses).filter(({ last_day }) => last_day >= dayKey(next)));
  if (!first) return undefined;
  return first > dayKey(next) ? startOfWeek(fromKey(first)) : next;
}

const STARTS = { Spring: [0, 20], Summer: [4, 20], Fall: [7, 31] };

/** About when "Fall 2026" began, for a semester without classes. */
export function startOfTerm(term: string) {
  const [month, day] = STARTS[term.split(" ")[0] as keyof typeof STARTS] ?? STARTS.Spring;
  return new Date(Number(term.slice(-4)), month!, day);
}

/** Those in Pittsburgh, if there are any: other campuses begin their terms on other days. */
export function onMainCampus(sections: ClassSection[]) {
  const here = sections.filter(({ location }) => location.startsWith("Pittsburgh"));
  return here.length > 0 ? here : sections;
}

/** Where to go from the week of `day` (YYYY-MM-DD) to see these classes: undefined when that week has some, or when all are over. */
export function weekWith(classes: ClassSection[], day: string): Date | undefined {
  const sections = onMainCampus(classes);
  const week = startOfWeek(fromKey(day));
  const [first, last] = [dayKey(week), dayKey(addDays(week, 6))];
  if (sections.some(({ first_day, last_day }) => first_day <= last && last_day >= first)) return;
  const today = dayKey(campusNow());
  const next = sections
    .filter(({ last_day }) => last_day >= today)
    .map(({ first_day }) => first_day)
    .sort()[0];
  return next === undefined ? undefined : fromKey(next > today ? next : today);
}
