"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import EventRow from "@components/EventRow";
import FollowButton from "@components/FollowButton";
import { DetailPane, ListSection } from "@components/Pane";
import SectionPicker from "@components/SectionPicker";
import { weekday } from "@components/calendar/DayNumber";
import Button from "@components/ui/Button";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useCalendar, useLens, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useOrgColors } from "../../../hooks/useOrgColors";
import { useResource } from "../../../hooks/useResource";
import { useShowClasses } from "../../../hooks/useShowClasses";
import { getCourse } from "../../../utils/api/organizations";
import { formatBlockHours, formatDay } from "../../../utils/calendarUtils";
import { addDays, dayKey } from "../../../utils/days";
import { choiceOf, isUndecided, semesterName } from "../../../utils/sections";
import { endOf, keyOf, nameOf, type Session, startOf } from "../../../utils/session";
import type { CourseSummary } from "../../../utils/types";

const WEEKS_AHEAD = 4;
/** Big courses have dozens in a week, and the sections come after them. */
const SHOWN = 6;

/** "Today", "Wed 3", or "Tue, Jan 12" when it is more than a week away. */
function dayLabel(date: Date, now: Date) {
  if (dayKey(date) === dayKey(now)) return "Today";
  if (date < addDays(now, 7)) return `${weekday(date)} ${date.getDate()}`;
  // Breaks after the weekday, where the column is too narrow for both.
  return formatDay(date).replace(/ (\d+)$/, "\u00a0$1");
}

/** An online session has the address of the meeting for its place. */
const placeOf = ({ location }: Session) =>
  /^https?:/i.test(location) ? location.split("/")[2] : location || "Place not listed";

/** The seven days from today, or from the first session when all are later, as before classes start. */
function Help({ courseId }: { courseId: number }) {
  const { lens } = useCalendar();
  const [all, setAll] = useState(false);
  // Without the lens the answer leaves out a course that is not followed.
  const isAsked = typeof lens === "object" && lens.host === courseId;
  const now = new Date();
  const { sessions, loading, failed, retry } = useSessions(
    isAsked ? dayKey(now) : "",
    dayKey(addDays(now, 7 * WEEKS_AHEAD)),
  );
  const coming = sessions.filter(
    (session) => session.course_id === courseId && endOf(session) > now,
  );
  const first = coming[0] ? startOf(coming[0]) : now;
  const end = addDays(first < addDays(now, 7) ? now : first, 7);
  const help = coming.filter((session) => startOf(session) < end);

  return (
    <ListSection title="Office hours and tutoring">
      {help.slice(0, all ? undefined : SHOWN).map((session) => (
        <EventRow
          key={keyOf(session)}
          session={session}
          label={dayLabel(startOf(session), now)}
          title={formatBlockHours(startOf(session), endOf(session))}
        >
          {session.title.replace(`${nameOf(session)} `, "")}, {placeOf(session)}
        </EventRow>
      ))}
      {!all && help.length > SHOWN && (
        <li>
          <Button
            variant="quiet"
            size="sm"
            className="-ml-3 max-md:h-11"
            onClick={() => setAll(true)}
          >
            {help.length - SHOWN} more
          </Button>
        </li>
      )}
      {help.length === 0 && (
        <li className="text-[13px] text-muted">
          {failed ? (
            <LoadError onRetry={retry}>Could not load office hours.</LoadError>
          ) : loading ? (
            <Skeleton className="my-1 h-4 w-2/3" />
          ) : (
            "None listed for this course"
          )}
        </li>
      )}
    </ListSection>
  );
}

function Course({ course }: { course: CourseSummary }) {
  const { org_id, number, name, terms, last_offered } = course;
  useLens({ host: org_id });
  const color = useOrgColors().get(org_id);
  const inSchedule = useSchedule().courses.find((other) => other.org_id === org_id);
  const { day } = useCalendar();
  const show = useShowClasses();

  // Only on opening: afterwards the calendar stays where the person puts it.
  const isReady = day !== "";
  useEffect(() => {
    if (isReady) show(terms.flatMap(({ sections }) => sections));
  }, [isReady, terms]);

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
          {number} <span className="block text-[15px] font-normal">{name}</span>
        </h1>
        <FollowButton orgId={org_id} name={number} primary />
      </div>
      {terms.length === 0 ? (
        <p className="mt-4 text-sm text-muted">
          {last_offered ? `Last offered ${semesterName(last_offered)}` : "No sections listed"}
        </p>
      ) : (
        <>
          <Help courseId={org_id} />
          <div className="mt-5">
            {inSchedule && isUndecided(inSchedule) && (
              <p className="mb-1 text-sm font-medium">{choiceOf(inSchedule)}</p>
            )}
            <SectionPicker orgId={org_id} terms={terms} />
          </div>
        </>
      )}
    </>
  );
}

export default function CoursePage() {
  const { number } = useParams<{ number: string }>();
  const { data: course, error, retry } = useResource(getCourse, number);

  return (
    <DetailPane back="Courses">
      {course && <Course key={course.org_id} course={course} />}
      {error === "missing" && <Empty>Course not found</Empty>}
      {error === "failed" && <LoadError onRetry={retry}>Could not load this course.</LoadError>}
      {!course && !error && (
        <div aria-busy className="space-y-3 pt-1">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      )}
    </DetailPane>
  );
}
