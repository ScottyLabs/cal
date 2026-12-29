import type { EventType } from "../types/EventType";
import { BUILDINGS } from "./buildings";
import { placeText, whereOf } from "./places";
import { toFindable } from "./search";
import { hostNames, onSameDay, type Session } from "./session";

const isFromCatalog = (event: Pick<EventType, "source_url">) =>
  !!event.source_url?.includes("/SOCServlet/");

export const siteOf = (url: string) =>
  url.includes("tartanconnect") ? "TartanConnect" : "another site";

/** Where an event that nobody added here comes from, in a sentence. */
export function sourceOf({ calendar_source_id, source_url }: EventType) {
  if (calendar_source_id) return "a linked calendar";
  if (!source_url) return undefined;
  return siteOf(source_url);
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
> &
  Pick<Session, "cohost" | "place_in_text" | "topics"> & {
    /** Of the club that holds it. */ logo?: string | null;
  };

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
    place_in_text: event.place_in_text,
    topics: event.topics,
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

/** Without the tags of a calendar, which the API only leaves in texts from before. Also on the server, which cannot read HTML. */
export const plainText = (description: string) =>
  description
    .replaceAll(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n")
    .replaceAll(/<\/?(html|html-blob|p|div|span|a|b|i|u|em|strong|font|ul|ol|li)( [^<>]*)?>/gi, "")
    .replaceAll("&nbsp;", " ")
    .trim();

/** The same thing on other dates has the same. */
export const titleKey = ({ host_id, title }: Pick<Session, "host_id" | "title">) =>
  `${host_id}/${title}`;

/** To find it by its title, its hosts, its topics and place, and by the `words` of its description. "DH 1211" is also "Doherty Hall 1211". */
export function toFindableEvent(session: Session, words = "") {
  const { building } = whereOf(session);
  const where = [
    placeText(session.location) ? session.location : session.place_in_text,
    building,
    ...(building ? BUILDINGS[building]!.names : []),
  ];
  return toFindable(session, session.title, [
    hostNames(session),
    [...(session.topics ?? []), ...where].join(" "),
    words,
  ]);
}
