import type { ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchPublic, previewOf } from "../../utils/shared";
import type { OrgSummary } from "../../utils/types";

type Params = { params: Promise<{ id: string }> };

const isOrgId = (id: string) => /^\d+$/.test(id);

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  if (!isOrgId(id)) notFound();
  const org = await fetchPublic<OrgSummary>(`/organizations/${id}/summary`);
  return org ? previewOf(org.name, org.description, org.logo) : { title: "Club" };
}

export default async function ClubLayout({ children, params }: Params & { children: ReactNode }) {
  if (!isOrgId((await params).id)) notFound();
  return children;
}
