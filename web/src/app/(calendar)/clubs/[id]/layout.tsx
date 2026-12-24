import type { ReactNode } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { OrgSummary } from "../../../utils/types";

type Params = { params: Promise<{ id: string }> };

const isOrgId = (id: string) => /^\d+$/.test(id);

/** Names the club in the tab and where the link is shared. */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  if (!isOrgId(id)) return {};
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/organizations/${id}/summary`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return {};
    const org = (await response.json()) as OrgSummary;
    return { title: org.name, description: org.description ?? undefined };
  } catch {
    // The page itself says when the API is down.
    return { title: "Club" };
  }
}

export default async function OrgLayout({ children, params }: Params & { children: ReactNode }) {
  if (!isOrgId((await params).id)) notFound();
  return children;
}
