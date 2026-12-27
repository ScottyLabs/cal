import { useSchedule } from "~/context/ScheduleContext";
import { haveLectures, sectionName } from "../../utils/sections";
import type { Session } from "../../utils/session";

/** The name of the section of a class, or of another one of that course. */
export function useSectionName() {
  const { courses } = useSchedule();
  return (session: Session, name = session.section!) => {
    const terms = courses.find(({ org_id }) => org_id === session.host_id)?.terms ?? [];
    const term = terms.find(({ semester }) => semester === session.semester);
    return sectionName(name, !!term && haveLectures(term.sections));
  };
}
