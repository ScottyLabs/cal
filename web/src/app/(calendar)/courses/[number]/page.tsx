"use client";

import { useParams } from "next/navigation";
import EventRow from "@components/EventRow";
import FollowButton from "@components/FollowButton";
import { DetailPane, ListSection } from "@components/Pane";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useLens, useSessions } from "~/context/CalendarContext";
import { useOrgColors } from "../../../hooks/useOrgColors";
import { useResource } from "../../../hooks/useResource";
import { getCourse } from "../../../utils/api/organizations";
import { formatBlockHours, formatDay } from "../../../utils/calendarUtils";
import { addDays, dayKey } from "../../../utils/days";
import { endOf, keyOf, startOf } from "../../../utils/session";
import { semesterName } from "../../../utils/sections";
import type { CourseSummary } from "../../../utils/types";

function Course({ course }: { course: CourseSummary }) {
  useLens({ host: course.org_id });
  const color = useOrgColors().get(course.org_id);
  const today = new Date();
  const { sessions } = useSessions(dayKey(today), dayKey(addDays(today, 7)));
  const help = sessions.filter(
    (session) => session.course_id === course.org_id && endOf(session) > today,
  );

  return (
    <>
      <div className="flex items-start gap-3">
        <h1 className="min-w-0 flex-1 break-words text-xl font-medium leading-snug">
          {color && (
            <span
              aria-hidden
              className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
              style={{ background: color }}
            />
          )}
          {course.number}
          <span className="block text-[15px] font-normal">{course.name}</span>
        </h1>
        <FollowButton orgId={course.org_id} name={course.number} primary />
      </div>
      <ListSection title="Office hours and tutoring">
        {help.map((session) => (
          <EventRow
            key={keyOf(session)}
            session={session}
            label={formatDay(startOf(session))}
            title={formatBlockHours(startOf(session), endOf(session))}
          >
            {session.location}
          </EventRow>
        ))}
        {help.length === 0 && <li className="text-[13px] text-muted">None listed this week</li>}
      </ListSection>
      {course.terms.map(({ semester, sections }) => (
        <ListSection key={semester} title={semesterName(semester)}>
          <li className="text-[13px] text-muted">{sections.map(({ name }) => name).join(", ")}</li>
        </ListSection>
      ))}
    </>
  );
}

export default function CoursePage() {
  const { number } = useParams<{ number: string }>();
  const { data: course, error, retry } = useResource(getCourse, number);

  return (
    <DetailPane back="Courses">
      {course && <Course course={course} />}
      {error === "missing" && <Empty>Course not found</Empty>}
      {error === "failed" && <LoadError onRetry={retry}>Could not load this course.</LoadError>}
      {!course && !error && <Skeleton className="h-6 w-2/3" />}
    </DetailPane>
  );
}
