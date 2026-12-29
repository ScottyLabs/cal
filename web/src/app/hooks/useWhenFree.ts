import { useGoogle } from "~/context/GoogleContext";
import { useSchedule } from "~/context/ScheduleContext";

/** Whether the calendar has what the person does all week: classes, or their own Google Calendar. Until then, that nothing is there does not mean that they are free. `nothing`: they have neither. `failed`: there can be more in Google than is here. */
export function useWhenFree(): "known" | "nothing" | "loading" | "failed" {
  const { courses } = useSchedule();
  const { connection, isConnected, isKnown, hasFailed } = useGoogle();
  const hasClasses = courses.some(({ terms }) =>
    terms.some(({ chosen, needs }) => chosen.length > 0 || !needs),
  );
  if (hasFailed) return "failed";
  if (connection === "loading" || (isConnected && !isKnown)) return "loading";
  return hasClasses || isConnected ? "known" : "nothing";
}

export const useKnowsWhenFree = () => useWhenFree() === "known";
