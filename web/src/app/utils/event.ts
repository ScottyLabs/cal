import type { SavedOccurrence } from "~/context/EventStateContext";
import { EventType } from "../types/EventType";

// Feeds and the course catalog are where an event was imported from, not a page about it.
export const hasPage = (event: EventType) =>
  /^https?:\/\/(?!.*(\.ics\b|\/SOCServlet\/))/i.test(event.source_url ?? "");

// Course names start with their number: "15-122 Principles of Imperative Computation".
export const hostPath = (event: EventType) =>
  event.org_type === "COURSE" ? `/courses/${event.org?.split(" ")[0]}` : `/orgs/${event.org_id}`;

/** The catalog titles a section "15122 A", and everything else writes 15-122. */
export const displayTitle = (title: string, org?: string | null) =>
  title.replace(/^(\d{2})(\d{3})(?= )/, (number, department, rest) =>
    org?.startsWith(`${department}-${rest} `) ? `${department}-${rest}` : number,
  );

export const isFromCatalog = (event: EventType) => !!event.source_url?.includes("/SOCServlet/");

export const toEvent = (occurrence: SavedOccurrence) =>
  ({ ...occurrence, id: occurrence.event_id }) as unknown as EventType;

/** An event as the one occurrence it was listed with. The negative id is never that of a real occurrence. */
export const toOccurrence = (event: EventType) =>
  ({ ...event, id: -event.id, event_id: event.id }) as unknown as SavedOccurrence;
