import { CoursePoster } from "@components/preview/LinkPosters";
import { weeksOf } from "../../../utils/courseWeek";
import { colorOfHost } from "../../../utils/orgColors";
import { fetchPublic } from "../../../utils/shared";
import type { CourseSummary } from "../../../utils/types";
import { noPicture, pictureOf, shared } from "~/server/linkPicture";

type Context = { params: Promise<{ number: string }> };

/** What a chat shows of the link of a course. */
export async function GET(_: Request, { params }: Context) {
  const { number } = await params;
  if (!/^\d\d-\d{3}$/.test(number)) return noPicture();
  const course = await fetchPublic<CourseSummary>(`/courses/${number}`);
  if (!course) return noPicture();
  // Of the semester that is on or comes next, where it has the most sections.
  const [week] = weeksOf(course.terms[0]?.sections ?? []).sort(
    (a, b) => b.slots.length - a.slots.length,
  );
  return pictureOf(
    <CoursePoster
      number={course.number}
      name={course.name}
      color={colorOfHost(course.org_id)}
      slots={week?.slots ?? []}
    />,
    { cache: shared(3600) },
  );
}
