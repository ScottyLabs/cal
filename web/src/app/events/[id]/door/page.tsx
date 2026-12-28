import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Door from "@components/event/Door";
import { fromLinkId } from "../../../utils/open";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ day?: string }> };

export const metadata: Metadata = { title: "Check-in", robots: { index: false } };

/** The screen at the door of an event, whose code guests scan to check in. */
export default async function DoorPage({ params, searchParams }: Props) {
  const [{ id }, { day }] = await Promise.all([params, searchParams]);
  const { id: eventId, key } = fromLinkId(id) ?? notFound();
  return <Door id={eventId} linkKey={key} day={day} site={process.env.APP_URL ?? ""} />;
}
