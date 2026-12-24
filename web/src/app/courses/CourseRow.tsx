import FollowButton from "@components/FollowButton";
import OpenLink from "@components/OpenLink";
import { useHostColor } from "../hooks/useOrgColors";
import type { Course, ListedCourse } from "../utils/types";
import CourseWeek from "./CourseWeek";
import { countText, weekOfFollowed, weekOfListed } from "./week";

type Props = {
  course: ListedCourse;
  /** The same one, when the person follows it. */
  followed?: Course;
  isOpen: boolean;
};

export default function CourseRow({ course, followed, isOpen }: Props) {
  const colorOf = useHostColor();
  return (
    <li
      className={`relative grid grid-cols-[62px_minmax(0,1fr)] gap-x-3.5 border-b py-3.5 ${isOpen ? "border-ink shadow-[0_1px_0_rgb(var(--ink))]" : "border-line"}`}
    >
      <CourseWeek
        meetings={followed ? weekOfFollowed(followed) : weekOfListed(course)}
        width={62}
        height={54}
        gap={3}
        line={0.6}
        color={followed ? colorOf(course.org_id) : "rgb(var(--ink))"}
      />
      <OpenLink
        to={{ kind: "course", number: course.number }}
        aria-current={isOpen}
        className="group min-w-0 rounded text-[12.5px] leading-4 after:absolute after:inset-0 max-md:text-[13.5px] max-md:leading-[18px]"
      >
        <span className="num block text-[19px] leading-[21px] decoration-2 underline-offset-[3px] group-hover:underline">
          {course.number}
        </span>
        <span className="mt-px line-clamp-2">{course.name}</span>
        <span className="mt-px block text-faint">{countText(course)}</span>
      </OpenLink>
      <div className="absolute right-0 top-[15px]">
        <FollowButton orgId={course.org_id} name={course.number} />
      </div>
    </li>
  );
}
