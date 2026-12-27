import { cache } from "react";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";
import type { PosterEvent } from "~/app/utils/poster";
import type { ClassPage, EventPage } from "~/app/utils/types";

dayjs.extend(utc);
dayjs.extend(timezone);

/** What anyone may read of an event, for the preview of its link. Nothing when it cannot be had soon: the page itself then says why. */
export const loadEvent = cache(
  async (id: string, day?: string): Promise<EventPage | ClassPage | undefined> => {
    const query = day ? `?${new URLSearchParams({ day }).toString()}` : "";
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/events/${id}/page${query}`, {
        next: { revalidate: 60 },
        signal: AbortSignal.timeout(3000),
      });
      return response.ok ? ((await response.json()) as EventPage | ClassPage) : undefined;
    } catch (error) {
      console.error("Failed to load the event of a link", id, error);
      return undefined;
    }
  },
);

/** On the clocks where it is, because the one of the server is somewhere else. */
export function posterOf({
  title,
  date,
  all_day,
  timezone,
  poster,
  picture,
}: EventPage): PosterEvent {
  const there = (iso: string) => new Date(dayjs(iso).tz(timezone).format("YYYY-MM-DDTHH:mm:ss"));
  return {
    title,
    start: there(date.start),
    end: there(date.end),
    allDay: all_day,
    poster,
    picture,
  };
}
