import { cache } from "react";
import type { PlanAbout } from "~/app/utils/api/plans";
import type { ClassPage, EventPage } from "~/app/utils/types";

/** What the API says to anyone, for the preview of a link. Nothing when it cannot be had soon: the page itself then says why. */
async function read<T>(path: string): Promise<T | undefined> {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(3000),
    });
    return response.ok ? ((await response.json()) as T) : undefined;
  } catch (error) {
    console.error("Failed to load what a link is about", path, error);
    return undefined;
  }
}

export const loadEvent = cache((id: string, day?: string) => {
  const query = day ? `?${new URLSearchParams({ day }).toString()}` : "";
  return read<EventPage | ClassPage>(`/events/${id}/page${query}`);
});

export const loadPlan = (token: string) =>
  read<PlanAbout>(`/plans/${encodeURIComponent(token)}`);
