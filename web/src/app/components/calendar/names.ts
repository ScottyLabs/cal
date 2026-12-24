import { formatBlockHours } from "../../utils/calendarUtils";
import { placeOf } from "../../utils/event";
import { sectionName } from "../../utils/sections";
import { endOf, type Session, startOf, titleOf } from "../../utils/session";

const NUMBER = /\b(\d\d)-?(\d{3})\b/;

/** "15-122" for a class, and for help, which can come from an academic center that names the course in the title. */
export function courseNumber({ host, title }: Session) {
  const [, department, course] = NUMBER.exec(host) ?? NUMBER.exec(title)!;
  return `${department}-${course}`;
}

const isOfficeHours = ({ title }: Session) => /office hours|\bOH\b/i.test(title);

/** What help is, without its course: "Office hours". */
export function helpName(sessions: Session[]) {
  const names = new Set(
    sessions.map(({ title }) => title.replace(NUMBER, "").replace(/^[\s:,-]+|[\s:,-]+$/g, "")),
  );
  if (names.size === 1) return [...names][0] || "Help";
  return sessions.every(isOfficeHours) ? "Office hours" : "Office hours and tutoring";
}

/** Beside its number on a bracket, where there is room for no more. */
export const shortHelp = (sessions: Session[]) => (sessions.every(isOfficeHours) ? "OH" : "help");

/** Its room or place. A link is where an online meeting is, not something to read. */
export const roomOf = (session: Session) =>
  /^https?:/i.test(session.location) ? "" : placeOf(session);

/** From the first start to the last end. */
export function hoursOf(sessions: Session[]) {
  const starts = sessions.map((session) => startOf(session).getTime());
  const ends = sessions.map((session) => endOf(session).getTime());
  return { start: new Date(Math.min(...starts)), end: new Date(Math.max(...ends)) };
}

type Label = {
  name: string;
  /** Of a course: never cut, it gets smaller where there is no room. */
  isNumber?: boolean;
  note?: string;
};

/** What a block says. The sections of an open course say which they are, the course is beside them. */
export function labelOf(sessions: Session[]): Label {
  const session = sessions[0]!;
  if (session.kind === "help") {
    return { name: courseNumber(session), isNumber: true, note: helpName(sessions) };
  }
  if (session.kind !== "class") return { name: session.title };
  if (session.going) {
    return { name: courseNumber(session), isNumber: true, note: sectionName(session.section!) };
  }
  return {
    name: sessions.map(({ section }) => section).join(", "),
    note: formatBlockHours(startOf(session), endOf(session)),
  };
}

/** All of it, for a screen reader or a tooltip: "15-122 C, L". */
export const fullName = (sessions: Session[]) =>
  sessions[0]!.kind === "help"
    ? `${courseNumber(sessions[0]!)} ${helpName(sessions)}`
    : [titleOf(sessions[0]!), ...sessions.slice(1).map(({ section }) => section)].join(", ");
