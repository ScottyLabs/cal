import { cache } from "react";
import type { ClassPage, EventPage } from "~/app/utils/types";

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
