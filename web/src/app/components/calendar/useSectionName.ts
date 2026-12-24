import { useSchedule } from "~/context/ScheduleContext";
import { isLecture, type Session } from "../../utils/session";

/** "Lecture 2", "Recitation B" where the course has lectures too, "Section F" where it does not. */
export function useSectionName() {
  const { courses } = useSchedule();
  return (session: Session) => {
    const section = session.section!;
    if (isLecture(session)) return section.replace("Lec", "Lecture");
    const terms = courses.find(({ org_id }) => org_id === session.host_id)?.terms ?? [];
    const hasLectures = terms.some(
      ({ semester, sections }) =>
        semester === session.semester && sections.some(({ is_lecture }) => is_lecture),
    );
    return `${hasLectures ? "Recitation" : "Section"} ${section}`;
  };
}
