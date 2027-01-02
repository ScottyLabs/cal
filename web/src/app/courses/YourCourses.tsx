"use client";

import { useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import ListSection from "@components/list/ListSection";
import { helpName } from "@components/calendar/names";
import OpenLink from "@components/OpenLink";
import { LoadError, Skeleton } from "@components/ui/States";
import { retry } from "../data/store";
import { useNow } from "../hooks/useNow";
import { useHostColor } from "../hooks/useHostColor";
import { hostStyle } from "../utils/orgColors";
import { shortName } from "../utils/api/organizations";
import { dayName, formatStart } from "../utils/calendarUtils";
import { addDays, dayKey } from "../utils/days";
import { endOf, type Session, startOf } from "../utils/session";
import CourseWeek from "./CourseWeek";
import { choiceOf } from "../utils/sections";
import { weekOfFollowed } from "./week";

const GRID = "grid grid-cols-4 gap-y-6 -mr-3.5 max-lg:grid-cols-2";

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
  const { courses, loading, failed, chosenId, term } = useSchedule();
  const title = chosenId !== null && term ? `Your courses in ${term}` : "Your courses";
  const now = useNow();
  // Two weeks back, to know which courses have some.
  const { sessions } = useSessions(dayKey(addDays(now, -14)), dayKey(addDays(now, 7)));
  const colorOf = useHostColor();

  if (failed) {
    return (
      <ListSection title={title}>
        <LoadError onRetry={retry}>Couldn't load your courses.</LoadError>
      </ListSection>
    );
  }
  if (loading) {
    return (
      <ListSection title={title}>
        <div aria-busy className={GRID}>
          {[0, 1, 2, 3].map((card) => (
            <div key={card} className="pr-3.5">
              <Skeleton className="aspect-[4/5]" />
              <Skeleton className="mt-[9px] h-3 w-4/5" />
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
                className="group block rounded"
              >
                <span
                  className="host-full flex aspect-[4/5] flex-col overflow-hidden rounded px-3 pb-3 pt-2.5 transition-transform duration-200 group-hover:-translate-y-[3px]"
                  style={hostStyle(colorOf(course.org_id))}
                >
                  <span className="num block text-40 font-extrabold leading-[38px] tracking-tighter condensed">
                    {shortName(course.name)}
                  </span>
                  <span className="mt-1 line-clamp-2 block font-semibold leading-[17px]">
                    {choiceOf(course)}
                  </span>
                  <CourseWeek
                    meetings={weekOfFollowed(course)}
                    width={200}
                    height={142}
                    gap={6}
                    line={1.5}
                    color=""
                    isOnColor
                    className="mt-auto h-auto w-full"
                  />
                </span>
                <span className="mt-[7px] block min-h-[18px] text-muted">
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
