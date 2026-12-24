"use client";

import { useState } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { coursePath } from "../utils/api/organizations";
import { sectionName } from "../utils/sections";
import type { Course } from "../utils/types";
import HostRow from "./HostRow";
import OrgSearch from "./OrgSearch";
import Button from "./ui/Button";
import { Empty, LoadError, Skeleton } from "./ui/States";
import Switch from "./ui/Switch";

function sectionsOf({ terms }: Course) {
  const term = terms[0];
  if (!term) return "Not offered now";
  if (term.needs) return <span className="text-ink">Choose a {term.needs}</span>;
  return term.chosen.map(sectionName).join(", ");
}

/** The person's courses, with a way to add one. */
export default function FollowedCourses() {
  const { courses, loading, failed, reloadSchedule } = useSchedule();
  const { showHelp, setShowHelp } = useCalendar();
  const [isAdding, setIsAdding] = useState(false);

  if (failed) {
    return (
      <LoadError onRetry={() => void reloadSchedule()}>Could not load your courses.</LoadError>
    );
  }
  if (loading) {
    return (
      <div aria-busy className="space-y-5 pt-2">
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-9 w-4/5" />
        ))}
      </div>
    );
  }
  return (
    <>
      {isAdding ? (
        <OrgSearch kind="course" onClose={() => setIsAdding(false)} />
      ) : (
        <Button className="mb-2 max-md:h-11" onClick={() => setIsAdding(true)}>
          Add a course
        </Button>
      )}
      {courses.length === 0 && !isAdding && <Empty>Your classes go here.</Empty>}
      <ul className="space-y-1">
        {courses.map((course) => (
          <HostRow
            key={course.org_id}
            orgId={course.org_id}
            name={course.name}
            href={coursePath(course.name)}
          >
            {sectionsOf(course)}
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
