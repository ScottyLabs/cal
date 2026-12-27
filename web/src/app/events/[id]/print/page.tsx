import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PrintPoster from "@components/event/PrintPoster";
import { loadEvent } from "~/server/event";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ day?: string }> };

export const metadata: Metadata = { title: "Print poster", robots: { index: false } };

/** The poster of an event on a sheet of paper, with a code that leads back to it. */
export default async function PrintPage({ params, searchParams }: Props) {
  const [{ id }, { day }] = await Promise.all([params, searchParams]);
  const event = /^\d+$/.test(id) ? await loadEvent(id, day) : undefined;
  if (!event || "class_of" in event) notFound();
  const link = `${process.env.APP_URL}/events/${id}${day ? `?day=${day}` : ""}`;
  return <PrintPoster page={event} link={link} />;
}
