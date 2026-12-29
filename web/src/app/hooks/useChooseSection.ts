import { useAuth } from "~/context/AuthContext";
import { FROM_SCHEDULE, inSchedule, SCHEDULE, useSchedule } from "~/context/ScheduleContext";
import { useToast } from "~/context/ToastContext";
import { propose } from "../data/store";
import { shortName } from "../utils/api/organizations";
import { chooseSection } from "../utils/api/schedules";
import { withSection } from "../utils/sections";
import type { Course, OpenCourse } from "../utils/types";

/** Nothing is taken in the other semesters of a course that is added by choosing a section. */
const added = ({ org_id, name, terms }: OpenCourse): Course => ({
  org_id,
  name,
  terms: terms.map((term) => ({ ...term, chosen: [], needs: null, missing: [] })),
  isNew: true,
});

const chosenOf = (courses: Course[], id: number, semester: string) =>
  courses.find(({ org_id }) => org_id === id)?.terms.find((term) => term.semester === semester)
    ?.chosen ?? [];

/** Chooses a section for its whole semester, and follows the course. A section of null means the course is not taken then. */
export function useChoose() {
  const { courses, currentScheduleId, loading, failed } = useSchedule();
  const { isSignedIn, signIn } = useAuth();
  const toast = useToast();

  const choose = async (course: OpenCourse, semester: string, section: string | null) => {
    if (!isSignedIn) return signIn();
    if (loading || failed || !currentScheduleId) return;
    const { org_id: id } = course;
    const pick = (one: Course) =>
      one.org_id === id
        ? {
            ...one,
            terms: one.terms.map((term) =>
              term.semester === semester ? withSection(term, section) : term,
            ),
          }
        : one;
    const before = chosenOf(courses, id, semester);
    if (section === null && before.length > 0) {
      const undo = async () => {
        for (const one of before) await choose(course, semester, one);
      };
      toast({
        message: `Removed ${shortName(course.name)} classes`,
        action: { label: "Undo", onClick: () => void undo() },
      });
    }
    try {
      await propose(
        SCHEDULE,
        inSchedule(currentScheduleId, (now) => {
          const isThere = now.courses.some(({ org_id }) => org_id === id);
          return {
            ...now,
            courses: (isThere ? now.courses : [...now.courses, added(course)]).map(pick),
          };
        }),
        () => chooseSection(currentScheduleId, id, semester, section),
        FROM_SCHEDULE,
      );
    } catch (error) {
      console.error("Failed to save the section", error);
      toast({
        message: "Couldn't save your section",
        action: { label: "Try again", onClick: () => void choose(course, semester, section) },
      });
    }
  };
  return choose;
}

/** The same for one course, with the sections that are chosen in a semester. */
export function useChooseSection(course: OpenCourse) {
  const { courses } = useSchedule();
  const choose = useChoose();
  return {
    choose: (semester: string, section: string | null) => choose(course, semester, section),
    chosenIn: (semester: string) => chosenOf(courses, course.org_id, semester),
  };
}
