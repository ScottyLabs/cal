import type { EventType } from "../types/EventType";
import { isPlace } from "../components/LocationLink";
import { onSameDay, type Session } from "./session";

export const isFromCatalog = (event: Pick<EventType, "source_url">) =>
  !!event.source_url?.includes("/SOCServlet/");

// Feeds and the course catalog are where an event was imported from, not a page about it.
export const hasPage = (event: EventType) =>
  /^https?:\/\/(?!.*(\.ics\b|\/SOCServlet\/))/i.test(event.source_url ?? "");

export type ListedEvent = Pick<
  EventType,
  | "id"
  | "title"
  | "start_datetime"
  | "end_datetime"
  | "is_all_day"
  | "event_timezone"
  | "location"
  | "org_id"
  | "org"
  | "org_type"
  | "source_url"
> & { /** Of the club that holds it. */ logo?: string | null };

/** An event of a search or a list, until the calendar has loaded its week and knows more. */
export function toSession(event: ListedEvent): Session {
  const isCourse = event.org_type === "COURSE";
  const section = isFromCatalog(event) ? event.title.replace(/^\d+ /, "") : undefined;
  const timezone = event.event_timezone ?? "America/New_York";
  const hostId = Number(event.org_id);
  return onSameDay({
    event_id: event.id,
    day: new Date(event.start_datetime).toLocaleDateString("en-CA", { timeZone: timezone }),
    title: event.title,
    start: event.start_datetime,
    end: event.end_datetime,
    all_day: event.is_all_day,
    timezone,
    location: event.location,
    host_id: hostId,
    host: event.org ?? "",
    logo: event.logo,
    kind: section ? "class" : isCourse ? "help" : "event",
    repeats: null,
    going: false,
    every: false,
    section,
    ...(isCourse && !section && { course_id: hostId }),
  });
}

/** Google Calendar feeds send HTML descriptions; the rest are plain text. */
export function plainText(description: string) {
  // TartanConnect cuts this label off.
  description = description.replace("All Students ( Undergraduate and ...", "All students");
  if (!/<(html|p|br|div|span|a|b|ul)\b/i.test(description)) return description.trim();
  const html = description.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n");
  return new DOMParser().parseFromString(html, "text/html").body.textContent?.trim() ?? "";
}

const ONLINE = /^(virtual|online|remote|zoom)\b/i;

/** Its place or that it is online, and nothing where an import only has a placeholder. */
export const placeOf = ({ location }: Session) =>
  isPlace(location) || ONLINE.test(location) ? location : "";

const wordsOf = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\p{M}'\u2019]/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Whether every word of `term` starts a word of the title, host or place. Case, accents and apostrophes do not matter. */
export function matches(session: Session, term: string) {
  const words = wordsOf(`${session.title} ${session.host} ${placeOf(session)}`);
  return wordsOf(term).every((wanted) => words.some((word) => word.startsWith(wanted)));
}
