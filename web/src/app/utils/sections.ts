import dayjs from "dayjs";
import { formatHours } from "./dateService";
import { addDays, dayKey, fromKey, startOfWeek } from "./days";
import { groupBy } from "./helpers";
import type { ClassSection, Course, CourseTerm, SectionMeeting } from "./types";

const DAYS = { SU: "Sun", MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat" };

/** "Spring_27" -> "Spring 2027", "Summer1_27" -> "Summer 1 2027". */
export const semesterName = (semester: string) =>
  semester.replace(/(\d?)_/, (_, session) => (session ? ` ${session} 20` : " 20"));

export const isLecture = (name: string) => name.startsWith("Lec");

/** "Section A", "Lec 1", and "Lecture" for the only one. */
export const sectionName = (name: string) =>
  name === "Lec" ? "Lecture" : isLecture(name) ? name : `Section ${name}`;

const formatDays = ({ days }: SectionMeeting) =>
  days.map((day) => DAYS[day]).join(" ") || "Days not set";

/** "Mon Wed Fri 10:00 - 10:50 AM", in the campus's time. */
const formatMeeting = (meeting: SectionMeeting, timeZone: string) =>
  `${formatDays(meeting)} ${formatHours(meeting.start_datetime, meeting.end_datetime, timeZone)}`;

/** "Jan 19 - Mar 5" when the sections of a campus do not all run as long, as with minis. */
function sectionDates(section: ClassSection, sections: ClassSection[]) {
  const dates = ({ first_day, last_day }: ClassSection) =>
    `${dayjs(first_day).format("MMM D")} - ${dayjs(last_day).format("MMM D")}`;
  const differs = sections.some(
    (other) => other.location === section.location && dates(other) !== dates(section),
  );
  return differs ? dates(section) : undefined;
}

/** The lectures and sections of each campus. `choosable` leaves out a lecture that everyone there has. */
function byCampus(sections: ClassSection[]) {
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

export const isUndecided = ({ terms }: Course) => terms.some(({ needs }) => needs);

/** "Lec 2, Section B", or what is left to choose. */
export function choiceOf({ terms }: Course) {
  if (terms.length === 0) return "Not offered now";
  const term = terms.find(({ chosen, needs }) => needs || chosen.length > 0);
  if (!term) return "No section chosen";
  return term.needs ? `Choose a ${term.needs}` : term.chosen.map(sectionName).join(", ");
}

const minutes = (datetime: string, timeZone: string) => {
  const time = dayjs(datetime).tz(timeZone);
  return time.hour() * 60 + time.minute();
};

/** Sorts by days, then by time: "135 0600 0650" is Mon Wed Fri at 10. */
const slotOf = ({ meetings, event_timezone, first_day, last_day }: ClassSection) =>
  [
    ...meetings.map(({ days, start_datetime, end_datetime }) =>
      [
        days.map((day) => Object.keys(DAYS).indexOf(day)).join(""),
        ...[start_datetime, end_datetime].map((datetime) =>
          String(minutes(datetime, event_timezone)).padStart(4, "0"),
        ),
      ].join(" "),
    ),
    first_day,
    last_day,
  ].join();

/** The sections as a timetable: for each group of days, for each time, the sections that meet then. */
function byTime(sections: ClassSection[]): ClassSection[][][] {
  const slots = groupBy(sections, slotOf).sort(([a], [b]) => (slotOf(a!) < slotOf(b!) ? -1 : 1));
  return groupBy(slots, ([section]) => formatDays(section!.meetings[0]!));
}

function overlap(a: ClassSection, b: ClassSection) {
  if (a.event_timezone !== b.event_timezone) return false;
  if (a.first_day > b.last_day || b.first_day > a.last_day) return false;
  const at = (datetime: string) => minutes(datetime, a.event_timezone);
  return a.meetings.some((x) =>
    b.meetings.some(
      (y) =>
        x.days.some((day) => y.days.includes(day)) &&
        at(x.start_datetime) < at(y.end_datetime) &&
        at(y.start_datetime) < at(x.end_datetime),
    ),
  );
}

/** The numbers of the courses with a chosen section that meets at the same time as this one. */
const overlappingCourses = (section: ClassSection, courses: Course[]) =>
  courses
    .filter(({ terms }) =>
      terms.some(({ sections, chosen }) =>
        sections.some((other) => chosen.includes(other.name) && overlap(section, other)),
      ),
    )
    .map((course) => course.name.split(" ")[0]!);

/** The sections of a semester as they are listed: for each campus its lectures and the rest, by days and time. `others` are the other courses of the student. */
export const timetablesOf = (sections: ClassSection[], others: Course[]) =>
  byCampus(sections).flatMap((campus, _, campuses) => {
    const { name, lectures, choosable } = campus;
    const list = (title: string, listed: ClassSection[]) => ({
      title: `${title}${listed.length > 1 ? "s" : ""}${campuses.length > 1 ? `, ${name}` : ""}`,
      isChoice: choosable.includes(listed[0]!),
      isOfOneLecture: listed === campus.others && lectures.length > 1,
      days: byTime(listed).map((slots) => ({
        name: formatDays(slots[0]![0]!.meetings[0]!),
        times: slots.map((slot) => {
          const { meetings, event_timezone } = slot[0]!;
          const { start_datetime, end_datetime } = meetings[0]!;
          const [first, ...more] = meetings.map((meeting) =>
            formatMeeting(meeting, event_timezone),
          );
          const overlaps = overlappingCourses(slot[0]!, others);
          const notes = [
            ...more,
            sectionDates(slot[0]!, sections) ?? [],
            overlaps.length > 0 ? `Overlaps ${overlaps.join(", ")}` : [],
          ].flat();
          return {
            hours: formatHours(start_datetime, end_datetime, event_timezone),
            notes,
            label: [first!, ...notes].join(", "),
            sections: slot,
          };
        }),
      })),
    });
    return [
      ...(lectures.length > 0 ? [list("Lecture", lectures)] : []),
      ...(campus.others.length > 0
        ? [list(lectures.length > 0 ? "Recitation" : "Section", campus.others)]
        : []),
    ];
  });

/** Where to go from the week of `day` (YYYY-MM-DD) to see these classes: undefined when that week has some, or when all are over. */
export function weekWith(sections: ClassSection[], day: string): Date | undefined {
  const week = startOfWeek(fromKey(day));
  const [first, last] = [dayKey(week), dayKey(addDays(week, 6))];
  if (sections.some(({ first_day, last_day }) => first_day <= last && last_day >= first)) return;
  const today = dayKey(new Date());
  const next = sections
    .filter(({ last_day }) => last_day >= today)
    .map(({ first_day }) => first_day)
    .sort()[0];
  return next === undefined ? undefined : fromKey(next > today ? next : today);
}
