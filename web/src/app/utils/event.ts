import type { EventType } from "../types/EventType";
import { placeText } from "./places";
import { hostNames, onSameDay, type Session } from "./session";

const isFromCatalog = (event: Pick<EventType, "source_url">) =>
  !!event.source_url?.includes("/SOCServlet/");

/** Where an event that nobody added here comes from, in a sentence. */
export function sourceOf({ calendar_source_id, source_url }: EventType) {
  if (calendar_source_id) return "a linked calendar";
  if (!source_url) return undefined;
  return source_url.includes("tartanconnect") ? "TartanConnect" : "another site";
}

// Feeds and the course catalog are where an event was imported from, not a page about it.
export const hasPage = (event: { source_url?: string | null }) =>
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
  | "poster"
  | "picture"
> & Pick<Session, "cohost"> & { /** Of the club that holds it. */ logo?: string | null };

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
    cohost: event.cohost,
    poster: event.poster,
    picture: event.picture,
    kind: section ? "class" : isCourse ? "help" : "event",
    repeats: null,
    going: false,
    every: false,
    section,
    campus: section && event.location,
    ...(isCourse && !section && { course_id: hostId }),
  });
}

/** Google Calendar feeds send HTML descriptions; the rest are plain text. */
export function plainText(description: string) {
  // TartanConnect cuts this label off.
  description = description.replace("All Students ( Undergraduate and ...", "All students");
  if (!/<(html|p|br|div|span|a|b|ul)\b/i.test(description)) return description.trim();
  const html = description.replaceAll(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n");
  return new DOMParser().parseFromString(html, "text/html").body.textContent?.trim() ?? "";
}

const wordsOf = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/[\p{M}'\u2019]/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Whether every word of `term` starts a word of the title, host, topics or place. Case, accents and apostrophes do not matter. */
export function matches(session: Session, term: string) {
  const place = placeText(session.location);
  // "DH 1211" is also found as "Doherty Hall 1211", when that is how it was written.
  const words = wordsOf(
    [
      session.title,
      hostNames(session),
      ...(session.topics ?? []),
      place && `${place} ${session.location}`,
    ].join(" "),
  );
  return wordsOf(term).every((wanted) => words.some((word) => word.startsWith(wanted)));
}
