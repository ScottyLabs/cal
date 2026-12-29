import dayjs from "dayjs";
import { isOfficeHours } from "../components/calendar/names";
import type { AcademicDate } from "./academicDates";
import { formatMinutes, zoneName } from "./dateService";
import { addDays, dayKey } from "./days";
import { groupBy } from "./helpers";
import { meet, merged, type Span } from "./lanes";
import type { Open } from "./open";
import { byCampus } from "./sections";
import { hasHours, nameOf, type Session } from "./session";
import type { ClassSection, Course, FinalExam, HelpHours, SectionMeeting, Weekday } from "./types";

const DAY_NAMES = {
  SU: "Sun",
  MO: "Mon",
  TU: "Tue",
  WE: "Wed",
  TH: "Thu",
  FR: "Fri",
  SA: "Sat",
};
export const WEEKDAYS = Object.keys(DAY_NAMES) as Weekday[];
export const dayName = (day: Weekday) => DAY_NAMES[day];
const daysText = (days: Weekday[]) => days.map(dayName).join(" ");

export type OnDay = Span & { day: Weekday };
/** The sections of one kind that meet at the same time of a day. */
export type Slot = OnDay & { sections: ClassSection[] };
export type Kind = {
  name: "Lecture" | "Recitation" | "Section";
  sections: ClassSection[];
  /** Not for a lecture that comes with every recitation. */
  isChoice: boolean;
};

/** The sections of a semester on one campus, as they repeat every week on its clock. */
export type CourseWeek = { campus: string; timezone: string; kinds: Kind[]; slots: Slot[] };

/** A time on the clock of a place. */
function timeIn(timezone: string, start: string, end: string): Span {
  const at = dayjs(start).tz(timezone);
  const minutes = at.hour() * 60 + at.minute();
  return { start: minutes, end: minutes + dayjs(end).diff(at, "minute") };
}

const timeOf = (meeting: SectionMeeting, { event_timezone }: ClassSection) =>
  timeIn(event_timezone, meeting.start_datetime, meeting.end_datetime);

const timesOnDays = (section: ClassSection) =>
  section.meetings.flatMap((meeting) =>
    meeting.days.map((day) => ({ day, ...timeOf(meeting, section), section })),
  );

const inOrder = (a: OnDay, b: OnDay) =>
  WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day) || a.start - b.start || a.end - b.end;

/** One week for each campus. */
export const weeksOf = (sections: ClassSection[]): CourseWeek[] =>
  byCampus(sections).map(({ name, lectures, others, choosable }) => {
    const all = [...lectures, ...others];
    const kinds: Kind[] = [
      { name: "Lecture", sections: lectures, isChoice: choosable.includes(lectures[0]!) },
      {
        name: lectures.length > 0 ? "Recitation" : "Section",
        sections: others,
        isChoice: true,
      },
    ];
    return {
      campus: name,
      timezone: all[0]!.event_timezone,
      kinds: kinds.filter((kind) => kind.sections.length > 0),
      slots: groupBy(all.flatMap(timesOnDays), ({ day, start, end, section }) =>
        [day, start, end, section.is_lecture].join(),
      )
        .map((group) => {
          const { day, start, end } = group[0]!;
          return { day, start, end, sections: group.map(({ section }) => section) };
        })
        .sort(inOrder),
    };
  });

/** "Tue Thu" and "9:30 - 10:50 AM" for each meeting of a section, on the clock of its campus. */
export const meetingsOf = (section: ClassSection, meetings = section.meetings) =>
  meetings.map((meeting) => {
    const { start, end } = timeOf(meeting, section);
    return { days: daysText(meeting.days), hours: formatMinutes(start, end), room: meeting.room };
  });

export const timesOf = (section: ClassSection) =>
  meetingsOf(section)
    .map(({ days, hours }) => `${days} ${hours}`)
    .join(", ");

/** "Mon, May 3, 1 - 4 PM", on the clock of the campus, like its classes. */
export function examTime({ start, end }: FinalExam, { timezone }: CourseWeek) {
  const { start: from, end: to } = timeIn(timezone, start, end);
  return `${dayjs(start).tz(timezone).format("ddd, MMM D")}, ${formatMinutes(from, to)}`;
}

/** "Jan 12 - Mar 5" when the sections of a campus do not all run as long, as with minis. */
export function datesOf(section: ClassSection, week: CourseWeek) {
  const dates = ({ first_day, last_day }: ClassSection) =>
    `${dayjs(first_day).format("MMM D")} - ${dayjs(last_day).format("MMM D")}`;
  const all = week.kinds.flatMap(({ sections }) => sections);
  return all.some((other) => dates(other) !== dates(section)) ? dates(section) : undefined;
}

/** "GMT+3" when the clock of a place is not that of the person looking. */
export function otherZone(timezone: string, date = new Date()) {
  const zone = zoneName(date, timezone);
  return zone === zoneName(date) ? undefined : zone;
}

function overlap(a: ClassSection, b: ClassSection) {
  if (a.event_timezone !== b.event_timezone) return false;
  if (a.first_day > b.last_day || b.first_day > a.last_day) return false;
  return timesOnDays(a).some((x) => timesOnDays(b).some((y) => x.day === y.day && meet(x, y)));
}

/** The numbers of the courses with a chosen section at the same time as this one. */
export const overlapsOf = (section: ClassSection, courses: Course[]) =>
  courses
    .filter(({ terms }) =>
      terms.some(({ sections, chosen }) =>
        sections.some((other) => chosen.includes(other.name) && overlap(section, other)),
      ),
    )
    .map(({ name }) => name.split(" ")[0]!);

export type Busy = OnDay & { name: string };

/** What the person goes to in a week, on another clock. */
export const busyIn = (timezone: string, sessions: Session[]): Busy[] =>
  sessions
    .filter((session) => session.going && hasHours(session))
    .map((session) => ({
      day: WEEKDAYS[dayjs(session.start).tz(timezone).day()]!,
      ...timeIn(timezone, session.start, session.end),
      name: nameOf(session),
    }));

/** "Mon", or "Mon Wed": the days of a week that would have classes, but the university has none. */
export function daysOffWith({ slots }: CourseWeek, sunday: Date, dates: AcademicDate[]) {
  const off = new Set(dates.filter(({ is_off }) => is_off).map(({ day }) => day));
  return daysText(
    WEEKDAYS.filter(
      (day, i) => off.has(dayKey(addDays(sunday, i))) && slots.some((slot) => slot.day === day),
    ),
  );
}

/** Whether the person is in a section at a time of its week: as they chose, with what they changed for the one week of these sessions. */
export function inWeek(sessions: Session[], chosen: string[], timezone: string) {
  const key = (name: string, { day, start }: Omit<OnDay, "end">) => `${name} ${day} ${start}`;
  const known = new Map(
    sessions
      // One from before they chose another section says nothing.
      .filter(({ section, every }) => !!section && every === chosen.includes(section))
      .map(({ section, start, end, going }) => {
        const day = WEEKDAYS[dayjs(start).tz(timezone).day()]!;
        return [key(section!, { day, ...timeIn(timezone, start, end) }), going];
      }),
  );
  return (name: string, at: OnDay) => known.get(key(name, at)) ?? chosen.includes(name);
}

const fromClock = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** `date` is the next one, or the first of several. */
export type HelpOnDay = OnDay & { date: HelpHours["dates"][number] };

/** Office hours or tutoring on each day of a normal week, those that follow or overlap each other as one. */
export function helpOnDays(help: HelpHours[]): HelpOnDay[] {
  const all = help
    .flatMap(({ days, start, end, dates }) => {
      const [from, to] = [fromClock(start), fromClock(end)];
      // What ends after midnight ends on the next day.
      const until = to > from ? to : to + 24 * 60;
      return days.map((day, i) => ({ day, start: from, end: until, date: dates[i]! }));
    })
    .sort((a, b) => a.start - b.start);
  return WEEKDAYS.flatMap((day) => {
    const ofDay = all.filter((hours) => hours.day === day);
    return merged(ofDay).map((span) => ({
      day,
      ...span,
      date: ofDay.find(({ start }) => start >= span.start)!.date,
    }));
  });
}

/** It opens like any other event. The others at that time are in it. */
export const openHelp = ({ date: { event_id: id, key, day } }: HelpOnDay): Open => ({
  kind: "event",
  id,
  key,
  day,
});

/** What help is called, on its own and beside a bracket. */
export function helpKinds(help: HelpHours[]) {
  const others = help.filter((hours) => !isOfficeHours(hours));
  const areTutoring = others.every(({ title }) => /tutor/i.test(title));
  return [
    { label: "Office hours", hours: help.filter(isOfficeHours) },
    { label: areTutoring ? "Tutoring" : "Other help", hours: others },
  ].filter(({ hours }) => hours.length > 0);
}
