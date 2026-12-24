"use client";

import { useParams } from "next/navigation";
import DetailPage from "@components/DetailPage";
import LocationLink from "@components/LocationLink";
import ScheduleButton from "@components/ScheduleButton";
import { useResource } from "../../hooks/useResource";
import { getCourse } from "../../utils/api/organizations";
import { formatHours } from "../../utils/dateService";
import { groupBy } from "../../utils/helpers";

const DAYS = { SU: "Sun", MO: "Mon", TU: "Tue", WE: "Wed", TH: "Thu", FR: "Fri", SA: "Sat" };

const dayNames = (days: string[]) =>
  Object.entries(DAYS)
    .flatMap(([code, name]) => (days.includes(code) ? name : []))
    .join(", ");

// "Spring_27" -> "Spring 2027"
const semesterName = (semester: string) => semester.replace("_", " 20");

export default function CoursePage() {
  const { number } = useParams<{ number: string }>();
  const { data: course, error } = useResource(getCourse, number);

  if (!course) {
    return (
      <DetailPage>
        {error && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {error === "missing"
              ? "Course not found"
              : "Could not load this course. Please try again."}
          </p>
        )}
      </DetailPage>
    );
  }

  const semesters = groupBy(course.sections, (section) => section.semester)
    .map((sections) => ({
      sections,
      start: sections.map((section) => section.start_datetime).sort()[0]!,
    }))
    .sort((a, b) => a.start.localeCompare(b.start));
  const start = semesters[0]?.start;

  return (
    <DetailPage date={start && new Date(start) > new Date() ? start : undefined}>
      <p className="text-sm text-gray-400">COURSE</p>
      <h1 className="mb-3 text-xl text-gray-900 dark:text-gray-100">
        {course.number} {course.name}
      </h1>
      <ScheduleButton orgId={course.org_id} />

      {semesters.length === 0 && (
        <p className="mt-6 text-sm text-gray-500 dark:text-gray-400">
          {course.last_offered
            ? `Last offered ${semesterName(course.last_offered)}`
            : "No sections listed"}
        </p>
      )}
      {semesters.map(({ sections }) => (
        <section key={sections[0]!.semester} className="mt-6 text-sm">
          <h2 className="text-base text-gray-900 dark:text-gray-100">
            {semesterName(sections[0]!.semester)}
          </h2>
          {groupBy(sections, (section) => section.location).map((sameLocation) => (
            <div key={sameLocation[0]!.location} className="mt-3 text-gray-500 dark:text-gray-400">
              <p>
                <LocationLink location={sameLocation[0]!.location} />
              </p>
              <ul className="mt-1 divide-y divide-gray-200 dark:divide-gray-700">
                {groupBy(sameLocation, (section) => section.name).map((meetings) => (
                  <li key={meetings[0]!.name} className="flex gap-3 py-1.5">
                    <span className="w-12 flex-shrink-0 text-gray-900 dark:text-gray-100">
                      {meetings[0]!.name}
                    </span>
                    <div>
                      {meetings.map((meeting) => (
                        <p key={meeting.id}>
                          {dayNames(meeting.days) || "Days not set"},{" "}
                          <span className="whitespace-nowrap">
                            {formatHours(
                              meeting.start_datetime,
                              meeting.end_datetime,
                              meeting.event_timezone,
                            )}
                          </span>
                        </p>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </DetailPage>
  );
}
