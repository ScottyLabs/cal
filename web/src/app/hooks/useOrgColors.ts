import { useMemo } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { assignOrgColors, NO_ORG_COLOR } from "../utils/orgColors";
import { belongsTo, type Session } from "../utils/session";

/** The color of every course and club that is followed, by org id. */
export function useOrgColors(): Map<number, string> {
  const { courses, clubs } = useSchedule();
  return useMemo(
    () => assignOrgColors([...courses, ...clubs].map((org) => org.org_id)),
    [courses, clubs],
  );
}

export function useSessionColor() {
  const colors = useOrgColors();
  return (session: Session) => colors.get(belongsTo(session)) ?? NO_ORG_COLOR;
}
