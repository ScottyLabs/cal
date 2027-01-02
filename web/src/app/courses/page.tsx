"use client";

import { useDeferredValue, useMemo } from "react";
import { useAuth } from "~/context/AuthContext";
import { useSchedule } from "~/context/ScheduleContext";
import ListPage from "@components/list/ListPage";
import ListSection from "@components/list/ListSection";
import LongList, { COLUMNS } from "@components/list/LongList";
import Button, { buttonClass } from "@components/ui/Button";
import Icon from "@components/ui/Icon";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useCourses } from "../hooks/useCourses";
import { useIsMobile } from "../hooks/useIsMobile";
import { useOpen } from "../hooks/useOpen";
import { useRemembered } from "../hooks/useRemembered";
import { search, toFindable } from "../utils/search";
import { askForCourses, useSetup } from "../utils/setup";
import { semesterName } from "../utils/sections";
import type { ListedCourse } from "../utils/types";
import CourseRow from "./CourseRow";
import DepartmentLink, { useDepartment } from "./DepartmentLink";
import Departments from "./Departments";
import { departmentName, departmentOf } from "./departmentNames";
import YourCourses from "./YourCourses";

const NONE: ListedCourse[] = [];

/** By number and section, or from their schedule in SIO, beside this page. */
function AddCourses() {
  const { isSignedIn } = useAuth();
  const { step } = useSetup();
  const isMobile = useIsMobile();
  if (!isSignedIn) return null;
  return (
    <Button
      variant={isMobile ? "quiet" : "primary"}
      size={isMobile ? "icon" : undefined}
      aria-label="Add courses"
      disabled={!!step}
      onClick={() => askForCourses("/courses")}
    >
      {isMobile ? <Icon name="plus" size={19} /> : "Add courses"}
    </Button>
  );
}

/** Those that match, best first. All of them without a search. */
function useFound(courses: ListedCourse[], term: string) {
  const findable = useMemo(
    () =>
      courses.map((course) =>
        toFindable(course, `${course.number} ${course.name}`, [], course.sections.length),
      ),
    [courses],
  );
  return useMemo(() => (term.trim() ? search(findable, term) : courses), [courses, findable, term]);
}

/** Every course of the semester: the person's own, then by department, or those that match a search. */
export default function CoursesPage() {
  const { data, failed, retry } = useCourses();
  const { courses: own, loading: isStarting } = useSchedule();
  const { open } = useOpen();
  const department = useDepartment();
  const [term, setTerm] = useRemembered("courses.term", "");
  // Typing stays fast while the list follows.
  const shownTerm = useDeferredValue(term);

  const courses = useMemo(() => {
    const all = data?.courses ?? NONE;
    return department ? all.filter(({ number }) => departmentOf(number) === department) : all;
  }, [data, department]);
  const found = useFound(courses, shownTerm);
  const isList = !!department || !!shownTerm.trim();
  const view = `courses/${department ?? ""}/${shownTerm.trim()}`;
  const semester = data?.semester ? semesterName(data.semester) : undefined;
  const openNumber = open?.kind === "course" ? open.number : undefined;

  return (
    <ListPage
      title={department ? `${department} ${departmentName(department)}` : "Courses"}
      detail={department ? (data ? courses.length : undefined) : semester}
      back={
        department && (
          <DepartmentLink
            className={`${buttonClass({ variant: "quiet", size: "sm" })} text-ink max-md:-ml-3`}
          >
            All departments
          </DepartmentLink>
        )
      }
      search={{
        label: "Search courses",
        placeholder: "Search courses",
        term,
        onChange: setTerm,
      }}
      action={<AddCourses />}
      view={view}
      hasTimes={!isList && (isStarting || own.length > 0)}
    >
      {!isList && <YourCourses />}
      {failed && (
        <ListSection className="pt-3">
          <LoadError onRetry={retry}>Couldn't load courses.</LoadError>
        </ListSection>
      )}
      {/* The departments are below the courses of the person, which can be none. */}
      {!failed && !data && (isList || !isStarting) && <Loading isList={isList} />}
      {data && !isList && !isStarting && data.courses.length > 0 && (
        <Departments courses={data.courses} />
      )}
      {data && data.courses.length === 0 && (
        <ListSection className="pt-3">
          <Empty>Next semester's courses aren't available yet.</Empty>
        </ListSection>
      )}
      {data && isList && data.courses.length > 0 && (
        <ListSection className="pb-10 pt-1.5 max-md:pb-[30px]">
          {found.length === 0 && (
            <Empty>
              {[
                `No courses in ${department ? `department ${department}` : semester}`,
                shownTerm.trim() && `match "${shownTerm.trim()}"`,
              ]
                .filter(Boolean)
                .join(" ")}
            </Empty>
          )}
          <LongList view={view} items={found}>
            {(course) => (
              <CourseRow
                key={course.org_id}
                course={course}
                followed={own.find(({ org_id }) => org_id === course.org_id)}
                isOpen={course.number === openNumber}
              />
            )}
          </LongList>
        </ListSection>
      )}
    </ListPage>
  );
}

function Loading({ isList }: { isList: boolean }) {
  return (
    <ListSection
      title={isList ? undefined : "Departments"}
      className={isList ? "pt-1.5" : "pt-3.5 max-md:pt-[18px]"}
    >
      <div aria-busy className={COLUMNS}>
        {Array.from({ length: 24 }, (_, i) => (
          <div
            key={i}
            className={
              isList ? "border-b border-line py-3.5" : "border-t border-line pb-[9px] pt-2"
            }
          >
            <Skeleton className={isList ? "h-[54px]" : "h-[26px] w-4/5"} />
          </div>
        ))}
      </div>
    </ListSection>
  );
}
