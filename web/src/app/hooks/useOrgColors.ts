import { useSchedule } from "~/context/ScheduleContext";
import { NO_ORG_COLOR } from "../utils/orgColors";
import { belongsTo, type Session } from "../utils/session";

/** The color of a course or club that is followed. */
export const useOrgColors = () => useSchedule().colors;

export function useSessionColor() {
  const colors = useOrgColors();
  return (session: Session) => colors.get(belongsTo(session)) ?? NO_ORG_COLOR;
}
