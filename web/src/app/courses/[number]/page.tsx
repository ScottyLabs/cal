"use client";

import { useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { FiCheck } from "react-icons/fi";
import type { SavedOccurrence } from "~/context/EventStateContext";
import { useUser } from "~/context/UserContext";
import DetailPage from "@components/DetailPage";
import ScheduleButton from "@components/ScheduleButton";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useChooseSection } from "../../hooks/useChooseSection";
import { useOrgColors } from "../../hooks/useOrgColors";
import { useResource } from "../../hooks/useResource";
import { getCourse } from "../../utils/api/organizations";
import {
  byCampus,
  formatMeeting,
  overlappingCourses,
  sectionDates,
  semesterName,
} from "../../utils/sections";
import type { CourseSummary, ScheduledSection } from "../../utils/types";

/** Every meeting of these sections, as events for the calendar. */
const occurrencesOf = (course: CourseSummary, sections: ScheduledSection[]): SavedOccurrence[] =>
  sections
    .flatMap((section) =>
      section.meetings.flatMap(({ starts, start_datetime, end_datetime }) => {
        const length = Date.parse(end_datetime) - Date.parse(start_datetime);
        return starts.map((start) => ({
          title: `${course.number} ${section.name}`,
          description: null,
          start_datetime: start,
          end_datetime: new Date(Date.parse(start) + length).toISOString(),
          location: section.location,
          is_all_day: false,
          event_timezone: section.event_timezone,
          source_url: null,
          recurrence: "RECURRING",
          org_id: course.org_id,
          org: course.name,
          category_id: 0,
        }));
      }),
    )
    // Below zero, so that they never meet the id of a real event.
    .map((occurrence, i) => ({ ...occurrence, id: -1 - i, event_id: -1 - i }));

export default function CoursePage() {
  const { number } = useParams<{ number: string }>();
  const { data: course, error, retry } = useResource(getCourse, number);
  const color = useOrgColors().get(course?.org_id ?? 0);
  const [previewed, setPreviewed] = useState<ScheduledSection[]>([]);
  const preview = useMemo(
    () => (course ? occurrencesOf(course, previewed) : []),
    [course, previewed],
  );

  if (!course) {
    return (
      <DetailPage>
        {error === "missing" && <Empty>Course not found</Empty>}
        {error === "failed" && <LoadError onRetry={retry}>Could not load this course.</LoadError>}
        {!error && (
          <div aria-busy className="space-y-3 pt-6">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-9 w-32" />
          </div>
        )}
      </DetailPage>
    );
  }

  const start = course.terms[0]?.sections
    .flatMap((section) => section.meetings.map((meeting) => meeting.start_datetime))
    .sort()[0];

  return (
    <DetailPage date={start && new Date(start) > new Date() ? start : undefined} preview={preview}>
      <p className="text-[13px] text-muted">Course</p>
      <h1 className="mb-4 mt-1 break-words text-xl font-medium leading-snug">
        {color && (
          <span
            aria-hidden
            className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle"
            style={{ backgroundColor: color }}
          />
        )}
        {course.number} {course.name}
      </h1>
      <ScheduleButton orgId={course.org_id} />

      {course.terms.length === 0 && (
        <p className="mt-5 text-sm text-muted">
          {course.last_offered
            ? `Last offered ${semesterName(course.last_offered)}`
            : "No sections listed"}
        </p>
      )}
      {course.terms.map((term) => (
        <TermSections
          key={term.semester}
          orgId={course.org_id}
          term={term}
          onPreview={setPreviewed}
        />
      ))}
    </DetailPage>
  );
}

type TermSectionsProps = {
  orgId: number;
  term: CourseSummary["terms"][number];
  /** The sections under the pointer or focus that the calendar does not show yet. */
  onPreview: (sections: ScheduledSection[]) => void;
};

function TermSections({ orgId, term: { semester, sections }, onPreview }: TermSectionsProps) {
  const { courses, currentScheduleId, loading, failed, reloadSchedule } = useUser();
  const { choose, saving } = useChooseSection(currentScheduleId ?? -1, orgId, reloadSchedule);
  const inSchedule = courses
    .find((course) => course.org_id === orgId)
    ?.terms.find((term) => term.semester === semester);
  const chosen = inSchedule?.chosen ?? [];
  const others = courses.filter((course) => course.org_id !== orgId);

  const pick = (name: string) => {
    if (loading || failed || saving || chosen.includes(name)) return;
    if ((currentScheduleId ?? -1) === -1) window.dispatchEvent(new Event("createSchedule"));
    // The pointer is still on the row, but the calendar now shows the section itself.
    else void choose(semester, name).then(() => onPreview([]));
  };

  return (
    <section className="mt-5 border-t border-line pt-5">
      <h2 className="flex justify-between gap-3 text-sm font-medium text-muted">
        {semesterName(semester)}
        {inSchedule?.needs && <span className="text-ink">Choose a {inSchedule.needs}</span>}
      </h2>
      {inSchedule?.missing.map((name) => (
        <p key={name} className="mt-1 text-[13px] text-muted">
          {name} is no longer offered
        </p>
      ))}
      {byCampus(sections).map(
        ({ name: campus, lectures, others: recitations, choosable }, _, campuses) => {
          const sharedLecture = lectures.filter((lecture) => !choosable.includes(lecture));
          const list = (title: string, rows: ScheduledSection[]) =>
            rows.length > 0 && (
              <>
                <h4 className="mt-3 text-[13px] text-muted">{title}</h4>
                <ul className="-mx-3 mt-1">
                  {rows.map((section) => (
                    <SectionRow
                      key={section.name}
                      section={section}
                      dates={sectionDates(section, sections)}
                      overlaps={overlappingCourses(section, others)}
                      chosen={chosen.includes(section.name)}
                      onPick={choosable.includes(section) ? () => pick(section.name) : undefined}
                      onPreview={(on) =>
                        onPreview(
                          on
                            ? [section, ...sharedLecture].filter(
                                ({ name }) => !chosen.includes(name),
                              )
                            : [],
                        )
                      }
                    />
                  ))}
                </ul>
              </>
            );
          return (
            <div key={campus}>
              {campuses.length > 1 && <h3 className="mt-4 text-sm font-medium">{campus}</h3>}
              {list(lectures.length > 1 ? "Lectures" : "Lecture", lectures)}
              {list(lectures.length > 0 ? "Recitations" : "Sections", recitations)}
              {lectures.length > 1 && recitations.length > 0 && (
                <p className="mt-2 text-[13px] text-muted">
                  Each recitation belongs to one lecture. SIO shows which.
                </p>
              )}
            </div>
          );
        },
      )}
    </section>
  );
}

type SectionRowProps = {
  section: ScheduledSection;
  dates?: string;
  /** Numbers of the courses that meet at the same time. */
  overlaps: string[];
  chosen: boolean;
  /** Left out for a lecture that comes with every recitation. */
  onPick?: () => void;
  onPreview: (on: boolean) => void;
};

function SectionRow({ section, dates, overlaps, chosen, onPick, onPreview }: SectionRowProps) {
  const row = "flex w-full items-baseline gap-2 px-3 py-2 text-left text-sm";
  const content = (
    <>
      <span className="w-12 flex-shrink-0">{section.name}</span>
      <span className="min-w-0 flex-1 text-[13px] text-muted">
        {section.meetings.map((meeting) => (
          <span key={meeting.start_datetime} className="block">
            {formatMeeting(meeting, section.event_timezone)}
          </span>
        ))}
        {dates && <span className="block">{dates}</span>}
        {overlaps.length > 0 && (
          <span className="block text-ink">Overlaps {overlaps.join(", ")}</span>
        )}
      </span>
    </>
  );
  if (!onPick) return <li className={row}>{content}</li>;
  return (
    <li>
      <button
        type="button"
        aria-pressed={chosen}
        onClick={onPick}
        onMouseEnter={() => onPreview(true)}
        onMouseLeave={() => onPreview(false)}
        onFocus={() => onPreview(true)}
        onBlur={() => onPreview(false)}
        className={`${row} min-h-11 rounded-lg hover:bg-fill md:min-h-9`}
      >
        {content}
        {chosen && <FiCheck aria-hidden size={16} className="flex-shrink-0 self-center" />}
      </button>
    </li>
  );
}
