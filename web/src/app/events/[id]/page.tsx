import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EventView from "@components/event/EventView";
import { formatBlockHours, formatLongDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { fromLinkId } from "../../utils/open";
import { placeText } from "../../utils/places";
import { posterThere } from "@components/event/posterThere";
import { hostNames } from "../../utils/session";
import { previewOf } from "../../utils/shared";
import { loadEvent } from "~/server/event";
import { canonical, eventData } from "~/server/found";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ day?: string }> };

async function read({ params, searchParams }: Props) {
  const [{ id: linkId }, { day }] = await Promise.all([params, searchParams]);
  const event = fromLinkId(linkId) ?? notFound();
  return { ...event, linkId, day: /^\d{4}-\d\d-\d\d$/.test(day ?? "") ? day : undefined };
}

/** What a chat shows of the link: its poster, with the title, day, time and place. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { linkId, day } = await read(props);
  const event = await loadEvent(linkId, day);
  if (!event) return {};
  if ("class_of" in event) return { title: event.class_of };
  const query = day ? `?day=${day}` : "";
  const link = {
    url: `/events/${linkId}${query}`,
    picture: `/events/${linkId}/poster${query}`,
    isPrivate: !event.is_listed,
  };
  if ("canceled" in event) {
    const about = `It was scheduled for ${formatLongDay(fromKey(event.day))}.`;
    const title = `Canceled: ${event.canceled}`;
    return previewOf({ ...link, title, about, alt: title });
  }

  const { title, host, cohost, date } = event;
  const { start, end, allDay } = posterThere(event);
  const when = [formatLongDay(start), ...(allDay ? [] : [formatBlockHours(start, end)])];
  const again = event.repeats === "weekly" && "every week";
  const about = [...when, again, placeText(date.location), hostNames({ host: host.name, cohost })]
    .filter(Boolean)
    .join(", ");
  return {
    ...canonical(`/events/${linkId}`),
    ...previewOf({ ...link, title, about, alt: [title, ...when].join(", ") }),
  };
}

export default async function EventPage(props: Props) {
  const { id, linkId, key, day } = await read(props);
  const event = await loadEvent(linkId, day);
  // Neither a class nor a canceled event.
  const data = event && "title" in event && event.is_listed && eventData(event);
  return (
    <>
      {data && (
        <script
          type="application/ld+json"
          // Not HTML, and a title cannot end the script.
          // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml
          dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replaceAll("<", "\\u003c") }}
        />
      )}
      <EventView id={id} linkKey={key} day={day} size="page" />
    </>
  );
}
