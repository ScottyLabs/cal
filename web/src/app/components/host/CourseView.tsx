"use client";

import { useEffect, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useOpenHost, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useHostColor } from "../../hooks/useHostColor";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useData } from "../../data/useData";
import { useShowClasses } from "../../hooks/useShowClasses";
import { getCourse, getOrgSummary } from "../../utils/api/organizations";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, startOfWeek } from "../../utils/days";
import { coverStyle } from "../../utils/orgColors";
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

type LayoutProps = { size: Size; children: ReactNode };

/** The same parts under each other in a panel, and side by side on a page. */
const Layout = ({ size, children }: LayoutProps) =>
  size === "panel" ? (
    children
  ) : (
    <div className="host-page">
      <div className="host-inner">{children}</div>
    </div>
  );

function Bar({ number, course }: { number: string; course?: CourseSummary }) {
  const canManage = useCanManage(course);
  return (
    <PageBar
      list="Courses"
      calendar={`/?open=${number}`}
      manages={canManage ? course?.org_id : undefined}
      name={number}
      path={`/courses/${number}`}
    />
  );
}

type HeadingProps = Pick<Props, "size" | "number"> & {
  course?: CourseSummary;
  name: ReactNode;
  follow: ReactNode;
};

/** Its number as large as it goes, on its color. */
function Heading({ size, number, course, name, follow }: HeadingProps) {
  const colorOf = useHostColor();
  const style = course ? coverStyle(colorOf(course.org_id)) : undefined;
  const cover = style ? "host-cover" : "";
  if (size === "page") {
    return (
      <div className={`host-cover-page ${cover}`} style={style}>
        <Bar number={number} course={course} />
        <header className="host-header">
          <div className="min-w-0">
            <h1 className="host-title host-title-number">{number}</h1>
            <div className="host-subtitle">{name}</div>
          </div>
          <div className="host-follow">{follow}</div>
        </header>
      </div>
    );
  }
  return (
    <header className={`host-cover-panel ${cover}`} style={style}>
      <h1 className="num pr-9 text-[64px] font-extrabold leading-[52px] tracking-tighter compressed">
        {number}
      </h1>
      <div className="mt-3 text-15 font-semibold leading-[19px]">{name}</div>
      <div className="mt-4">{follow}</div>
    </header>
  );
}

function Course({ course, event, day, size }: Omit<Props, "number"> & { course: CourseSummary }) {
  const { org_id, number, name, terms, last_offered, exams, help } = course;
  const open = { org_id, name: `${number} ${name}`, terms };
  const { followed } = useSchedule();
  const canManage = useCanManage(course);
  const { day: dayInView, selected } = useCalendar();
  const { data: host, error: hostError } = useData(`host/${org_id}`, () =>
    getOrgSummary(String(org_id)),
  );
  const events = (host?.upcoming ?? []).filter((event) => isCourseEvent(event, help));
  const held = [
    { title: "Upcoming events", upcoming: events, canHost: canManage },
    // Apart, because anyone can write its number in a title.
    { title: "From students and clubs", upcoming: host?.others ?? [], canHost: false },
  ];
  const isMobile = useIsMobile();
  const show = useShowClasses();
  const isPage = size === "page";
  const hasMeeting = event !== undefined && day !== undefined;
  // The main button is about that class then.
  const isInClass = hasMeeting && followed.has(org_id);
  useOpenHost(org_id, true);

  // Only on opening: afterwards the calendar stays where the person puts it. A phone has none beside this.
  const isReady = dayInView !== "" && !isPage && !isMobile && !hasMeeting;
  useEffect(() => {
    if (isReady) show(terms.flatMap(({ sections }) => sections));
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only on opening
  }, [isReady]);

  const follow = <FollowButton orgId={org_id} name={number} primary />;
  return (
    <>
      <Heading
        {...{ size, number, course, name }}
        follow={isInClass && !isPage ? <FollowButton orgId={org_id} name={number} /> : follow}
      />
      {hasMeeting && <ClassMeeting course={open} event={event} day={day} />}
      {!isPage && <PageLink to={{ kind: "course", number }}>View course page</PageLink>}
      <div className={isPage ? "" : "mt-[26px]"}>
        {terms.length > 0 ? (
          <Sections {...{ size, exams, help }} course={open} examsUnknown={course.exams_unknown} />
        ) : (
          <>
            <p className="mb-4 text-muted">
              {last_offered
                ? `Not offered this semester. Last offered ${semesterName(last_offered)}.`
                : "No sections listed"}
            </p>
            {help.length > 0 && <HelpFacts courseId={org_id} size="panel" help={help} />}
          </>
        )}
      </div>
      <ComingHelp courseId={org_id} number={number} help={help} isPage={isPage}>
        {(host || hostError) && (
          <>
            {host &&
              held.map(({ canHost, ...some }) => (
                <div
                  key={some.title}
                  className={`mt-[26px] empty:hidden ${isPage ? "host-columns" : ""}`}
                >
                  {isPage ? (
                    <HostPosters org={host} {...some} canHost={canHost} />
                  ) : (
                    <ComingUp org={host} {...some} />
                  )}
                </div>
              ))}
            {(course.about || course.website) && (
              <div className={`mt-[26px] ${isPage ? "max-w-[620px]" : ""}`}>
                <Part title="About">
                  <CourseAbout course={course} />
                </Part>
              </div>
            )}
            <div className="mt-[26px]">
              <HostStatus
                host={{ ...course, name: open.name }}
                kind="course"
                isPage={isPage}
                meeting={hasMeeting ? selected : undefined}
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
      <Skeleton className={size === "page" ? "h-[480px]" : "mt-[70px] h-[270px]"} />
    </div>
  );
}

/** A course: every section and all its help, in a week. */
export default function CourseView({ number, event, day, size }: Props) {
  // Which sections are theirs is known with it, and is drawn at once.
  const { loading: isStarting } = useSchedule();
  const { data: course, error, retry } = useData(`course/${number}`, () => getCourse(number));

  // Its week is asked for with it, and is there when it is drawn.
  const week = startOfWeek(campusNow());
  useSessions(size === "page" ? dayKey(week) : "", dayKey(addDays(week, 7)));

  if (error === "missing" && size === "page") notFound();
  return (
    <Layout size={size}>
      {course && !isStarting && (
        <Course key={course.org_id} course={course} event={event} day={day} size={size} />
      )}
      {error && size === "page" && <Bar number={number} />}
      {error === "missing" && <Empty>Course not found</Empty>}
      {error === "failed" && <LoadError onRetry={retry}>Couldn't load this course.</LoadError>}
      {(!course || isStarting) && !error && <Loading size={size} number={number} />}
    </Layout>
  );
}
