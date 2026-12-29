import type { Metadata } from "next";
import PlanView from "@components/plan/PlanView";
import { planPath } from "../../../utils/open";
import { howOf, rangeOf } from "../../../utils/plan";
import { previewOf } from "../../../utils/shared";
import { loadPlan } from "~/server/event";

type Props = { params: Promise<{ token: string }> };

/** What a chat shows of the link: who asks, and what for. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const plan = await loadPlan(token);
  if (!plan) return { title: "Find a time", robots: { index: false } };
  const { title, asks } = plan;
  const about = `${asks} wants to find a time: ${howOf(plan, plan.timezone)}, ${plan.repeats ? "starting " : ""}${rangeOf(plan)}`;
  return previewOf({
    title,
    about,
    picture: `${planPath(token)}/poster`,
    alt: title,
    isPrivate: true,
  });
}

export default async function PlanPage({ params }: Props) {
  return <PlanView token={(await params).token} />;
}
