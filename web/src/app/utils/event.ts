import { EventType } from "../types/EventType";

// Feeds and the course catalog are where an event was imported from, not a page about it.
export const hasPage = (event: EventType) =>
  /^https?:\/\/(?!.*(\.ics\b|\/SOCServlet\/))/i.test(event.source_url ?? "");

// Course names start with their number: "15-122 Principles of Imperative Computation".
export const hostPath = (event: EventType) =>
  event.org_type === "COURSE" ? `/courses/${event.org?.split(" ")[0]}` : `/orgs/${event.org_id}`;
