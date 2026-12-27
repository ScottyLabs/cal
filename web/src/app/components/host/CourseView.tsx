"use client";

import { useEffect, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useOpenHost, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useResource } from "../../hooks/useResource";
import { useToday } from "../../hooks/useNow";
import { useShowClasses } from "../../hooks/useShowClasses";
import { getCourse, getOrgSummary } from "../../utils/api/organizations";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, startOfWeek } from "../../utils/days";
import { semesterName } from "../../utils/sections";
import type { CourseSummary } from "../../utils/types";
import FollowButton from "../FollowButton";
import HostStatus from "../HostStatus";
import { Empty, LoadError, Skeleton } from "../ui/States";
import { CourseAbout } from "./About";
import ClassMeeting from "./ClassMeeting";
import ComingHelp, { isCourseEvent } from "./ComingHelp";
import ComingUp from "./ComingUp";
import HelpFacts from "./HelpFacts";
import HostPosters from "./HostPosters";
import type { Size } from "./HostWeek";
import PageBar from "./PageBar";
import PageLink from "./PageLink";
import Part from "../ui/Part";
import Sections from "./Sections";

type Props = {
  number: string;
  /** One meeting of a section, which is open in it. */
  event?: number;
  day?: string;
  size: Size;
};

/** Its staff, and site admins, who look after the pages that nobody runs yet. */
function useCanManage(course?: CourseSummary) {
  const { dbUser } = useAuth();
  return !!course && (course.yours || dbUser?.is_site_admin === true);
}

/** The same parts under each other in a panel, and side by side on a page. */
type LayoutProps = { size: Size; number: string; course?: CourseSummary; children: ReactNode };

function Layout({ size, number, course, children }: LayoutProps) {
  const canManage = useCanManage(course);
  if (size === "panel") return children;
  return (
    <div className="host-page">
      <div className="host-inner">
        <PageBar
          list="Courses"
          calendar={`/?open=${number}`}
          manages={canManage ? course?.org_id : undefined}
        />
        {children}
      </div>
    </div>
  );
}

function Heading({
  size,
  number,
  name,
  follow,
}: Pick<Props, "size" | "number"> & { name: ReactNode; follow: ReactNode }) {
  if (size === "page") {
    return (
      <header className="host-header">
        <div className="min-w-0">
          <h1 className="host-title host-title-number">{number}</h1>
          <div className="host-subtitle">{name}</div>
        </div>
        <div className="host-follow max-md:w-full">{follow}</div>
      </header>
    );
  }
  return (
    <header className="mb-3.5 pr-10">
      <h1 className="num text-40 leading-10 condensed [letter-spacing:-0.015em]">{number}</h1>
      <div className="mt-[5px] text-15 leading-[19px] text-muted">{name}</div>
    </header>
  );
}

function Course({ course, event, day, size }: Omit<Props, "number"> & { course: CourseSummary }) {
  const { org_id, number, name, terms, last_offered, exams, help } = course;
  const { followed } = useSchedule();
  const canManage = useCanManage(course);
  const { day: dayInView, version } = useCalendar();
  const { data: host, error: hostError } = useResource(getOrgSummary, String(org_id), version);
  const events = (host?.upcoming ?? []).filter((event) => isCourseEvent(event, help));
  const isMobile = useIsMobile();
  const show = useShowClasses();
  const isPage = size === "page";
  const hasMeeting = event !== undefined && day !== undefined;
  useOpenHost(org_id);

  // Only on opening: afterwards the calendar stays where the person puts it. A phone has none beside this.
  const isReady = dayInView !== "" && !isPage && !isMobile && !hasMeeting;
  useEffect(() => {
    if (isReady) show(terms.flatMap(({ sections }) => sections));
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only on opening
  }, [isReady, terms]);

  const follow = <FollowButton orgId={org_id} name={number} primary />;
  return (
    <>
      <Heading size={size} number={number} name={name} follow={follow} />
      {hasMeeting && <ClassMeeting orgId={org_id} event={event} day={day} />}
      {!isPage && (
        <>
          {!(hasMeeting && followed.has(org_id)) && <div className="mt-2">{follow}</div>}
          <PageLink to={{ kind: "course", number }}>View course page</PageLink>
        </>
      )}
      <div className={isPage ? "" : "mt-[26px]"}>
        {terms.length > 0 ? (
          <Sections orgId={org_id} terms={terms} size={size} exams={exams} help={help} />
        ) : (
          <>
            <p className="mb-4 text-muted">
              {last_offered
                ? `Not offered this semester. Last offered ${semesterName(last_offered)}.`
                : "No sections listed"}
            </p>
            {help.length > 0 && <HelpFacts size="panel" help={help} />}
          </>
        )}
      </div>
      <ComingHelp courseId={org_id} number={number} help={help} isPage={isPage}>
        {(host || hostError) && (
          <>
            {host && (
              <div className={`mt-[26px] empty:hidden ${isPage ? "host-columns" : ""}`}>
                {isPage ? (
                  <HostPosters org={host} upcoming={events} canHost={canManage} />
                ) : (
                  <ComingUp org={host} upcoming={events} />
                )}
              </div>
            )}
            {(course.about || course.website) && (
              <div className={`mt-[26px] ${isPage ? "max-w-[620px]" : ""}`}>
                <Part title="About">
                  <CourseAbout course={course} />
                </Part>
              </div>
            )}
            <div className="mt-[26px]">
              <HostStatus
                host={{ ...course, name: `${number} ${name}` }}
                kind="course"
                isPage={isPage}
              />
            </div>
          </>
        )}
      </ComingHelp>
    </>
  );
}

function Loading({ size, number }: Pick<Props, "size" | "number">) {
  return (
    <div aria-busy>
      <Heading
        size={size}
        number={number}
        name={<Skeleton className="my-0.5 h-[1em] w-56 max-w-full" />}
        follow={<Skeleton className="h-[42px] max-md:h-12" />}
      />
      {size === "panel" && <Skeleton className="h-[42px] max-md:h-12" />}
      <Skeleton className={size === "page" ? "h-[480px]" : "mt-[70px] h-[270px]"} />
    </div>
  );
}

/** A course: every section and all its help, in a week. */
export default function CourseView({ number, event, day, size }: Props) {
  const { version } = useCalendar();
  // Which sections are theirs is known with it, and is drawn at once.
  const { loading: isStarting } = useSchedule();
  const today = useToday();
  const {
    data: course,
    error,
    retry,
  } = useResource(
    getCourse,
    number,
    // Beside its page someone can change what is on it.
    size === "page" ? version : today,
  );

  // Its week is asked for with it, and is there when it is drawn.
  const week = startOfWeek(campusNow());
  useSessions(size === "page" ? dayKey(week) : "", dayKey(addDays(week, 7)));

  if (error === "missing" && size === "page") notFound();
  return (
    <Layout size={size} number={course?.number ?? number} course={course}>
      {course && !isStarting && (
        <Course key={course.org_id} course={course} event={event} day={day} size={size} />
      )}
      {error === "missing" && <Empty>Course not found</Empty>}
      {error === "failed" && <LoadError onRetry={retry}>Couldn't load this course.</LoadError>}
      {(!course || isStarting) && !error && <Loading size={size} number={number} />}
    </Layout>
  );
}
