import type { EventType } from "../types/EventType";
import { shortName } from "./api/organizations";
import type { Session } from "./session";

export const isFromCatalog = (event: EventType) => !!event.source_url?.includes("/SOCServlet/");

// Feeds and the course catalog are where an event was imported from, not a page about it.
export const hasPage = (event: EventType) =>
  /^https?:\/\/(?!.*(\.ics\b|\/SOCServlet\/))/i.test(event.source_url ?? "");

/** An event of a search or a list, until the calendar has loaded its week and knows more. */
export function toSession(event: EventType): Session {
  const isCourse = event.org_type === "COURSE";
  const section = isFromCatalog(event) ? event.title.replace(/^\d+ /, "") : undefined;
  const timezone = event.event_timezone ?? "America/New_York";
  const hostId = Number(event.org_id);
  return {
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
    kind: section ? "class" : isCourse ? "help" : "event",
    repeats: null,
    going: false,
    every: false,
    section,
    ...(isCourse && !section && { course_id: hostId }),
  };
}

/** The catalog titles a section "15122 A", and everything else writes 15-122. */
export const displayTitle = (event: EventType) =>
  isFromCatalog(event) && event.org
    ? event.title.replace(/^\d+/, shortName(event.org))
    : event.title;

/** Google Calendar feeds send HTML descriptions; the rest are plain text. */
export function plainText(description: string) {
  // TartanConnect cuts this label off.
  description = description.replace("All Students ( Undergraduate and ...", "All students");
  if (!/<(html|p|br|div|span|a|b|ul)\b/i.test(description)) return description.trim();
  const html = description.replace(/<br\s*\/?>|<\/(p|div|li)>/gi, "\n");
  return new DOMParser().parseFromString(html, "text/html").body.textContent?.trim() ?? "";
}
