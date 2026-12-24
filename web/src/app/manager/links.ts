import { formatTimeRange } from "../utils/dateService";
import type { CalendarSourceType } from "../utils/types";
import { count } from "./parts";

/** "origami@andrew.cmu.edu" for a Google calendar, otherwise the address. Leaves out the key in a private address. */
export function linkName(url: string): string {
  const id = /^https:\/\/calendar\.google\.com\/calendar\/ical\/([^/]+)\//.exec(url)?.[1];
  return id ? decodeURIComponent(id) : url.replace(/^\w+:\/\//, "");
}

export const isSyncing = (link: CalendarSourceType) =>
  link.last_sync_status === "pending" || link.last_sync_status === "syncing";

export function linkStatus(link: CalendarSourceType): string {
  const events = count(link.event_count, "event");
  const synced =
    link.last_fetched_at && formatTimeRange(link.last_fetched_at, link.last_fetched_at);
  if (isSyncing(link)) return "Syncing now";
  if (!link.active) return link.event_count ? `Off. Students do not see its ${events}.` : "Off";
  if (link.last_sync_status === "error") {
    const reason = link.last_error ?? "The last sync did not work. Try again.";
    return synced ? `${reason} Last synced ${synced}.` : reason;
  }
  if (link.event_count === 0) return "No events found in this calendar";
  return synced ? `${events}, synced ${synced}` : events;
}
