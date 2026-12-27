import { cache } from "react";
import type { PlanAbout } from "~/app/utils/api/plans";
import { fromLinkId } from "~/app/utils/open";
import type { CanceledPage, ClassPage, EventPage } from "~/app/utils/types";

/** What the API says to anyone, for the preview of a link and for a poster on paper, so always as it is now. Nothing when it cannot be had soon: the page itself then says why. */
async function read<T>(what: string, path: string): Promise<T | undefined> {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    return response.ok ? ((await response.json()) as T) : undefined;
  } catch (error) {
    // Not with its address, which can have the key of an event or the link of a plan.
    console.error("Failed to load what a link is about:", what, error);
    return undefined;
  }
}

/** `linkId`: as in the address, see `linkIdOf`. */
export const loadEvent = cache(async (linkId: string, day?: string) => {
  const event = fromLinkId(linkId);
  if (!event) return undefined;
  const { id, key } = event;
  const query = new URLSearchParams({ ...(day && { day }), ...(key && { key }) }).toString();
  return read<EventPage | ClassPage | CanceledPage>(
    `event ${id}`,
    `/events/${id}/page${query && `?${query}`}`,
  );
});

export const loadPlan = (token: string) =>
  read<PlanAbout>("a plan", `/plans/${encodeURIComponent(token)}`);
