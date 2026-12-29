"use client";

import { useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import ListSection from "@components/list/ListSection";
import { helpName } from "@components/calendar/names";
import OpenLink from "@components/OpenLink";
import { LoadError, Skeleton } from "@components/ui/States";
import { useNow } from "../hooks/useNow";
import { useHostColor } from "../hooks/useHostColor";
import { shortName } from "../utils/api/organizations";
import { dayName, formatStart } from "../utils/calendarUtils";
import { addDays, dayKey } from "../utils/days";
import { endOf, type Session, startOf } from "../utils/session";
import CourseWeek from "./CourseWeek";
import { choiceOf } from "../utils/sections";
import { weekOfFollowed } from "./week";

const GRID = "grid grid-cols-4 gap-y-6 max-lg:grid-cols-2 max-md:-mr-3.5";

/** "Office hours today at 5 PM" */
function helpText(session: Session, now: Date) {
  const start = startOf(session);
  const name = helpName([session]);
  if (start <= now) return `${name} until ${formatStart(endOf(session))}`;
  const day = dayName(start, now).replace(/^To/, "to");
  return `${name} ${day} at ${formatStart(start)}`;
}

/** The week of each course the person follows, with their sections and the next office hours. */
export default function YourCourses() {
  const { courses, loading, failed, reloadSchedule, chosenId, term } = useSchedule();
  const title = chosenId !== null && term ? `Your courses in ${term}` : "Your courses";
  const now = useNow();
  // Two weeks back, to know which courses have some.
  const { sessions } = useSessions(dayKey(addDays(now, -14)), dayKey(addDays(now, 7)));
  const colorOf = useHostColor();

  if (failed) {
    return (
      <ListSection title={title}>
        <LoadError onRetry={() => void reloadSchedule()}>Couldn't load your courses.</LoadError>
      </ListSection>
    );
  }
  if (loading) {
    return (
      <ListSection title={title}>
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
    <ListSection title={title}>
      <ul className={GRID}>
        {courses.map((course) => {
          const all = sessions.filter(
            ({ kind, course_id }) => kind === "help" && course_id === course.org_id,
          );
          const help = all.find((session) => endOf(session) > now);
          return (
            <li key={course.org_id} className="min-w-0 pr-3.5">
              <OpenLink
                to={{ kind: "course", number: shortName(course.name) }}
                className="block rounded"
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
                <span className="num block text-28 leading-8 tracking-tight condensed">
                  {shortName(course.name)}
                </span>
                <span className="mt-px block text-muted">{choiceOf(course)}</span>
                <span className="mt-px block min-h-[18px] text-muted">
                  {help && helpText(help, now)}
                  {!help && all.length > 0 && "No office hours posted this week"}
                </span>
              </OpenLink>
            </li>
          );
        })}
      </ul>
    </ListSection>
  );
}
