import dayjs from "dayjs";
import { formatHours } from "./dateService";
import { groupBy } from "./helpers";
import type { ClassSection, Course, SectionMeeting } from "./types";

const DAYS = { SU: "Sun", MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat" };

/** "Spring_27" -> "Spring 2027", "Summer1_27" -> "Summer 1 2027". */
export const semesterName = (semester: string) =>
  semester.replace(/(\d?)_/, (_, session) => (session ? ` ${session} 20` : " 20"));

/** "Section A", but "Lec 1". */
export const sectionName = (name: string) => (name.startsWith("Lec") ? name : `Section ${name}`);

/** "Mon Wed Fri 10:00 - 10:50 AM", in the campus's time. */
export function formatMeeting(meeting: SectionMeeting, timeZone: string) {
  const days = meeting.days.map((day) => DAYS[day]).join(" ") || "Days not set";
  return `${days} ${formatHours(meeting.start_datetime, meeting.end_datetime, timeZone)}`;
}

/** "Jan 19 - Mar 5" when the sections of a campus do not all run as long, as with minis. */
export function sectionDates(section: ClassSection, sections: ClassSection[]) {
  const dates = ({ first_day, last_day }: ClassSection) =>
    `${dayjs(first_day).format("MMM D")} - ${dayjs(last_day).format("MMM D")}`;
  const differs = sections.some(
    (other) => other.location === section.location && dates(other) !== dates(section),
  );
  return differs ? dates(section) : undefined;
}

/** The lectures and sections of each campus. `choosable` leaves out a lecture that everyone there has. */
export function byCampus<T extends ClassSection>(sections: T[]) {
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

const minutes = (datetime: string, timeZone: string) => {
  const time = dayjs(datetime).tz(timeZone);
  return time.hour() * 60 + time.minute();
};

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
export const overlappingCourses = (section: ClassSection, courses: Course[]) =>
  courses
    .filter(({ terms }) =>
      terms.some(({ sections, chosen }) =>
        sections.some((other) => chosen.includes(other.name) && overlap(section, other)),
      ),
    )
    .map((course) => course.name.split(" ")[0]!);
