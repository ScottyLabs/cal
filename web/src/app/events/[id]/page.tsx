import EventView from "@components/event/EventView";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ day?: string }> };

export default async function EventPage({ params, searchParams }: Props) {
  return <EventView id={Number((await params).id)} day={(await searchParams).day} size="page" />;
}
