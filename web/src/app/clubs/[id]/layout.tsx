import type { ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pictureFrom } from "~/server/linkPicture";
import { logoSources } from "../../utils/logo";
import { fetchPublic, previewOf } from "../../utils/shared";
import { canonical } from "~/server/found";
import type { OrgSummary } from "../../utils/types";

type Params = { params: Promise<{ id: string }> };

const isOrgId = (id: string) => /^\d+$/.test(id);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  if (!isOrgId(id)) notFound();
  const org = await fetchPublic<OrgSummary>(`/organizations/${id}/summary`);
  if (!org) return { title: "Club" };
  const { name, description: about, logo } = org;
  // Its poster is asked for next, and needs it soon.
  if (logo) void pictureFrom(logoSources(logo, true)[0]!);
  return {
    ...canonical(`/clubs/${id}`),
    ...previewOf({ title: name, about, picture: `/clubs/${id}/poster`, alt: name }),
  };
}

export default async function ClubLayout({ children, params }: Params & { children: ReactNode }) {
  if (!isOrgId((await params).id)) notFound();
  return children;
}
