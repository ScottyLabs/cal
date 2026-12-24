"use client";

import { useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import ListSection from "@components/list/ListSection";
import OpenLink from "@components/OpenLink";
import { LoadError, Skeleton } from "@components/ui/States";
import { useNow } from "../hooks/useNow";
import { useHostColor } from "../hooks/useOrgColors";
import { shortName } from "../utils/api/organizations";
import { formatStart } from "../utils/calendarUtils";
import { dayName } from "../utils/dayName";
import { addDays, dayKey } from "../utils/days";
import { helpName } from "../utils/help";
import { endOf, type Session, startOf } from "../utils/session";
import CourseWeek from "./CourseWeek";
import { sectionsText, weekOfFollowed } from "./week";

const GRID = "grid grid-cols-4 gap-y-6 max-lg:grid-cols-2 max-md:-mr-3.5";

/** "Office hours today at 5 PM" */
function helpText(session: Session, now: Date) {
  const start = startOf(session);
  if (start <= now) return `${helpName(session)} until ${formatStart(endOf(session))}`;
  const day = dayName(start).replace(/^To/, "to");
  return `${helpName(session)} ${day} at ${formatStart(start)}`;
}

/** The week of each course the person follows, with their sections and the next office hours. */
export default function YourCourses() {
  const { courses, loading, failed, reloadSchedule } = useSchedule();
  const now = useNow();
  const week = useSessions(dayKey(now), dayKey(addDays(now, 7)));
  const colorOf = useHostColor();

  if (failed) {
    return (
      <ListSection title="Yours">
        <LoadError onRetry={() => void reloadSchedule()}>Could not load your courses.</LoadError>
      </ListSection>
    );
  }
  if (loading) {
    return (
      <ListSection title="Yours">
        <div aria-busy className={GRID}>
          {[0, 1, 2, 3].map((card) => (
            <div key={card} className="pr-3.5">
              <Skeleton className="aspect-[200/128]" />
              <Skeleton className="mb-1 mt-3 h-7 w-20" />
              <Skeleton className="h-[34px] w-4/5" />
            </div>
          ))}
        </div>
      </ListSection>
    );
  }
  if (courses.length === 0) return null;
  return (
    <ListSection title="Yours">
      <ul className={GRID}>
        {courses.map((course) => {
          const help = week.sessions.find(
            (session) =>
              session.kind === "help" &&
              session.course_id === course.org_id &&
              endOf(session) > now,
          );
          return (
            <li key={course.org_id} className="min-w-0 pr-3.5">
              <OpenLink
                to={{ kind: "course", number: shortName(course.name) }}
                className="block rounded-[4px]"
              >
                <CourseWeek
                  meetings={weekOfFollowed(course)}
                  width={200}
                  height={128}
                  gap={6}
                  line={1.5}
                  color={colorOf(course.org_id)}
                  className="mb-3 h-auto w-full"
                />
                <span className="num block text-[30px] leading-8 tracking-[-0.015em] [font-stretch:76%]">
                  {shortName(course.name)}
                </span>
                <span className="mt-px block text-muted">{sectionsText(course)}</span>
                <span className="mt-px block min-h-[18px] text-muted">
                  {help && helpText(help, now)}
                  {!help && !week.loading && !week.failed && "No office hours this week"}
                </span>
              </OpenLink>
            </li>
          );
        })}
      </ul>
    </ListSection>
  );
}
