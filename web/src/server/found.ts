import type { Metadata } from "next";
import { posterThere } from "~/app/components/event/posterThere";
import { dayKey } from "~/app/utils/days";
import { plainText } from "~/app/utils/event";
import { linkIdOf } from "~/app/utils/open";
import { placeOf, placeText } from "~/app/utils/places";
import type { EventPage } from "~/app/utils/types";

const addressOf = (path: string) => `${process.env.APP_URL}${path}`;

/** The one address of a page that can be reached by several. */
export const canonical = (path: string): Metadata => ({
  alternates: { canonical: addressOf(path) },
});

/** An event as search engines read it, to show its day and place in the results. */
export function eventData(event: EventPage) {
  const { title, host, date, all_day: isAllDay } = event;
  const page = addressOf(`/events/${linkIdOf(event)}`);
  const { start, end } = posterThere(event);
  const place = placeText(date.location);
  const isOnline = placeOf(date.location).kind === "online";
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: title,
    startDate: isAllDay ? dayKey(start) : date.start,
    endDate: isAllDay ? dayKey(new Date(end.getTime() - 1)) : date.end,
    url: page,
    image: [`${page}/poster`],
    ...(event.description && { description: plainText(event.description) }),
    ...(isOnline
      ? { location: { "@type": "VirtualLocation", url: page } }
      : place && { location: { "@type": "Place", name: place, address: place } }),
    // The name of a student is not for search engines.
    ...(host.kind !== "person" && { organizer: { "@type": "Organization", name: host.name } }),
  };
}
