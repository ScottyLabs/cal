import type { Session } from "./session";

const NUMBER = /\b(\d\d)-?(\d{3})\b/;

/** "15-122". Help can come from an academic center that names the course in the title. */
export function courseNumber({ host, title }: Session) {
  const found = NUMBER.exec(host) ?? NUMBER.exec(title);
  return found ? `${found[1]}-${found[2]}` : host;
}

/** What help is, without its course: "Office hours". */
export function helpName({ title }: Session) {
  if (/office hours|\bOH\b/i.test(title)) return "Office hours";
  return title.replace(NUMBER, "").replace(/^[\s:,-]+|[\s:,-]+$/g, "") || "Help";
}
