import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import { askFor } from "../utils/sections";
import type { ClassSection, Course, ListedCourse } from "../utils/types";

dayjs.extend(utc);
dayjs.extend(timezone);

/** One section on the days it meets, in minutes after midnight on the clock of its campus. */
export type Meeting = { days: number[]; start: number; end: number; chosen: boolean };

const HOME = "Pittsburgh, Pennsylvania";
const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** A week has one clock, so it is that of one campus: Pittsburgh when the course is there. */
const mainCampus = (campuses: string[]) => (campuses.includes(HOME) ? HOME : campuses[0]);

const onCampus = ({ sections }: ListedCourse) => {
  const campus = mainCampus(sections.map((section) => section.campus));
  return sections.filter((section) => section.campus === campus);
};

export const weekOfListed = (course: ListedCourse): Meeting[] =>
  onCampus(course).flatMap(({ meetings }) =>
    meetings.map((meeting) => ({ ...meeting, chosen: false })),
  );

/** The semester with something chosen or left to choose, or else the first. */
const termOf = ({ terms }: Course) =>
  terms.find(({ chosen, needs }) => needs || chosen.length > 0) ?? terms[0];

function minutes(datetime: string, { event_timezone }: ClassSection) {
  const time = dayjs(datetime).tz(event_timezone);
  return time.hour() * 60 + time.minute();
}

/** Of a course the person follows, with their own sections. */
export function weekOfFollowed(course: Course): Meeting[] {
  const { sections = [], chosen = [] } = termOf(course) ?? {};
  const own = sections.filter(({ name }) => chosen.includes(name));
  const campus = mainCampus((own.length > 0 ? own : sections).map(({ location }) => location));
  return sections
    .filter(({ location }) => location === campus)
    .flatMap((section) =>
      section.meetings.map(({ days, start_datetime, end_datetime }) => ({
        days: days.map((day) => DAY_CODES.indexOf(day)),
        start: minutes(start_datetime, section),
        end: minutes(end_datetime, section),
        chosen: chosen.includes(section.name),
      })),
    );
}

/** "Lecture 2, Recitation B", or what is left to choose. */
export function sectionsText(course: Course) {
  const term = termOf(course);
  if (!term) return "Not offered this semester";
  if (term.needs) return askFor(term);
  if (term.chosen.length === 0) return "Classes hidden";
  const hasLectures = term.sections.some(({ is_lecture }) => is_lecture);
  return term.chosen
    .map((name) =>
      /^Lec\b/.test(name)
        ? name.replace("Lec", "Lecture")
        : `${hasLectures ? "Recitation" : "Section"} ${name}`,
    )
    .join(", ");
}

const count = (n: number, word: string) => (n > 0 ? [`${n} ${word}${n > 1 ? "s" : ""}`] : []);

/** "2 lectures, 22 recitations", with the campus when it is not Pittsburgh. */
export function countText(course: ListedCourse) {
  const sections = onCampus(course);
  const lectures = sections.filter(({ is_lecture }) => is_lecture).length;
  const { campus } = sections[0]!;
  return [
    ...count(lectures, "lecture"),
    ...count(sections.length - lectures, lectures > 0 ? "recitation" : "section"),
    ...(campus === HOME ? [] : [campus.split(",")[0]!]),
  ].join(", ");
}
