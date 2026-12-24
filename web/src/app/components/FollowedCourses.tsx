"use client";

import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { coursePath } from "../utils/api/organizations";
import { choiceOf, isUndecided } from "../utils/sections";
import CourseSearch from "./CourseSearch";
import HostRow from "./HostRow";
import { Empty, LoadError, Skeleton } from "./ui/States";
import Switch from "./ui/Switch";

/** The person's courses, with a search to add more. */
export default function FollowedCourses() {
  const { courses, loading, failed, reloadSchedule } = useSchedule();
  const { showHelp, setShowHelp } = useCalendar();

  if (failed) {
    return (
      <LoadError onRetry={() => void reloadSchedule()}>Could not load your courses.</LoadError>
    );
  }
  return (
    <>
      <CourseSearch />
      {loading && (
        <div aria-busy className="space-y-5 pt-2">
          {[0, 1, 2, 3].map((row) => (
            <Skeleton key={row} className="h-9 w-4/5" />
          ))}
        </div>
      )}
      {!loading && courses.length === 0 && <Empty>Your classes go here.</Empty>}
      <ul className="space-y-1">
        {courses.map((course) => (
          <HostRow
            key={course.org_id}
            orgId={course.org_id}
            name={course.name}
            href={coursePath(course.name)}
          >
            <span className={isUndecided(course) ? "text-ink" : ""}>{choiceOf(course)}</span>
          </HostRow>
        ))}
      </ul>
      {courses.length > 0 && (
        <div className="mt-3">
          <Switch label="Office hours and tutoring" checked={showHelp} onChange={setShowHelp} />
        </div>
      )}
    </>
  );
}
