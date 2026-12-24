import ClubView from "@components/host/ClubView";

export default async function ClubPage({ params }: { params: Promise<{ id: string }> }) {
  return <ClubView id={Number((await params).id)} size="page" />;
}
