import { PlanPoster } from "@components/preview/LinkPosters";
import { fromKey } from "../../../../utils/days";
import { daysOf, lengthOf, rangeOf } from "../../../../utils/plan";
import { noPicture, pictureOf, PRIVATE } from "~/server/linkPicture";
import { loadPlan } from "~/server/event";

type Context = { params: Promise<{ token: string }> };

/** What a chat shows of the link: what it is for and its days, and nothing about anyone. */
export async function GET(_: Request, { params }: Context) {
  const plan = await loadPlan((await params).token);
  if (!plan) return noPicture();
  return pictureOf(
    <PlanPoster
      title={plan.title}
      about={`${lengthOf(plan.minutes)}, ${rangeOf(plan)}`}
      days={daysOf(plan).map((day) => fromKey(day).getDate())}
    />,
    { cache: PRIVATE },
  );
}
