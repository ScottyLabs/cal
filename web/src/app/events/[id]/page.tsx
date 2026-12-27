import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EventView from "@components/event/EventView";
import { formatBlockHours, formatLongDay } from "../../utils/calendarUtils";
import { placeText } from "../../utils/places";
import { posterThere } from "@components/event/posterThere";
import { hostNames } from "../../utils/session";
import { loadEvent } from "~/server/event";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ day?: string }> };

async function read({ params, searchParams }: Props) {
  const [{ id }, { day }] = await Promise.all([params, searchParams]);
  if (!/^\d+$/.test(id)) notFound();
  return { id, day: /^\d{4}-\d\d-\d\d$/.test(day ?? "") ? day : undefined };
}

/** What a chat shows of the link: its poster, with the title, day, time and place. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { id, day } = await read(props);
  const event = await loadEvent(id, day);
  if (!event) return {};
  if ("class_of" in event) return { title: event.class_of };

  const { title, host, cohost, date } = event;
  const { start, end, allDay } = posterThere(event);
  const when = [formatLongDay(start), ...(allDay ? [] : [formatBlockHours(start, end)])];
  const description = [...when, placeText(date.location), hostNames({ host: host.name, cohost })]
    .filter(Boolean)
    .join(", ");
  const query = day ? `?day=${day}` : "";
  const url = `/events/${id}${query}`;
  const alt = [title, ...when].join(", ");
  const images = [{ url: `/events/${id}/poster${query}`, width: 1200, height: 630, alt }];
  return {
    metadataBase: new URL(process.env.APP_URL!),
    title,
    description,
    // Only for people with the link, so not for those who search the web.
    ...(!event.is_listed && { robots: { index: false } }),
    openGraph: { type: "website", siteName: "CMU Cal", title, description, url, images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function EventPage(props: Props) {
  const { id, day } = await read(props);
  return <EventView id={Number(id)} day={day} size="page" />;
}
