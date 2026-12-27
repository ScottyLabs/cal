import type { Metadata } from "next";
import PlanView from "@components/plan/PlanView";
import { lengthOf, rangeOf } from "../../../utils/plan";
import { loadPlan } from "~/server/event";

type Props = { params: Promise<{ token: string }> };

/** What a chat shows of the link: who asks, and what for. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const plan = await loadPlan((await params).token);
  // Only for people with the link, so not for those who search the web.
  const robots = { index: false };
  if (!plan) return { title: "Find a time", robots };
  const { title, asks } = plan;
  const description = `${asks} wants to find a time: ${lengthOf(plan.minutes)}, ${rangeOf(plan)}`;
  return {
    title,
    description,
    robots,
    openGraph: { type: "website", siteName: "CMU Cal", title, description },
    twitter: { card: "summary", title, description },
  };
}

export default async function PlanPage({ params }: Props) {
  return <PlanView token={(await params).token} />;
}
