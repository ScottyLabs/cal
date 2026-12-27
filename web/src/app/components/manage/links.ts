import { formatDay } from "../../utils/calendarUtils";
import type { CalendarSourceType } from "../../utils/types";

/** "origami@andrew.cmu.edu" for a Google calendar, otherwise the address. Leaves out the key in a private address. */
export function linkName(url: string): string {
  const id = /^https:\/\/calendar\.google\.com\/calendar\/ical\/([^/]+)\//.exec(url)?.[1];
  return id ? decodeURIComponent(id) : url.replace(/^\w+:\/\//, "");
}

export const isSyncing = (link: CalendarSourceType) =>
  link.last_sync_status === "pending" || link.last_sync_status === "syncing";

/** "20 min ago", "3 hr ago" or "Sat, Dec 20". */
function ago(at: Date, now: Date) {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 24 * 60 ? `${Math.floor(minutes / 60)} hr ago` : formatDay(at);
}

/** "171 events, checked 20 min ago", or why it has none. */
export function linkStatus(link: CalendarSourceType, now = new Date()): string {
  const { event_count: count, last_fetched_at: fetched } = link;
  if (isSyncing(link)) return "Syncing...";
  if (!link.active) return "Turned off";
  const checked = fetched && `checked ${ago(new Date(fetched), now)}`;
  if (link.last_sync_status === "error") {
    const reason = link.last_error ?? "The last sync failed.";
    return checked ? `${reason} Last ${checked}.` : reason;
  }
  const events = count ? `${count} event${count === 1 ? "" : "s"}` : "No events found";
  return checked ? `${events}, ${checked}` : events;
}
