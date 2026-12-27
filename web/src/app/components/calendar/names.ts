import { endOf, type Session, startOf, titleOf } from "../../utils/session";

const NUMBER = /\b(\d\d)-?(\d{3})\b/;

/** "15-122" for a class, and for help, which can come from an academic center that names the course in the title. */
export function courseNumber({ host, title }: Pick<Session, "host" | "title">) {
  const found = NUMBER.exec(host) ?? NUMBER.exec(title);
  return found ? `${found[1]}-${found[2]}` : host;
}

export const isOfficeHours = ({ title }: Pick<Session, "title">) =>
  /office hours|\bOH\b/i.test(title);

/** What help is, without its course: "Office hours", or "Office hours - Priya" with who holds them. */
export function helpName(sessions: Pick<Session, "title">[]) {
  const names = new Set(
    sessions.map(({ title }) =>
      title
        .replace(NUMBER, "")
        .replaceAll(/^[\s:,-]+|[\s:,-]+$/g, "")
        .replace(/^(office hours|OH\b)/i, "Office hours"),
    ),
  );
  if (names.size === 1) return [...names][0] || "Help";
  return sessions.every(isOfficeHours) ? "Office hours" : "Office hours and tutoring";
}

/** Beside its number on a bracket, where there is room for no more. */
export const shortHelp = (sessions: Session[]) => (sessions.every(isOfficeHours) ? "OH" : "help");

/** From the first start to the last end. */
export function hoursOf(sessions: Session[]) {
  const starts = sessions.map((session) => startOf(session).getTime());
  const ends = sessions.map((session) => endOf(session).getTime());
  return { start: new Date(Math.min(...starts)), end: new Date(Math.max(...ends)) };
}

/** "Lec 1" and "Lec 2". The exams of two lectures have one name. */
export const sectionsOf = (sessions: Session[]) => [
  ...new Set(sessions.map(({ section }) => section)),
];

/** In a line of text: "15-122 Lec 2", "15-122 C, L", "15-122 office hours". */
export const fullName = (sessions: Session[]) =>
  sessions[0]!.kind === "help"
    ? `${courseNumber(sessions[0]!)} ${helpName(sessions).replace(/^Office/, "office")}`
    : [titleOf(sessions[0]!), ...sectionsOf(sessions).slice(1)].join(", ");
