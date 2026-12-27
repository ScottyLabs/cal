import { useGcalEvents } from "~/context/GCalEventsContext";
import { useSchedule } from "~/context/ScheduleContext";

/** Whether the calendar has what the person does all week: classes, or their own Google Calendar. Until then, that nothing is there does not mean that they are free. */
export function useKnowsWhenFree() {
  const { courses } = useSchedule();
  const { isGoogleConnected } = useGcalEvents();
  const hasClasses = courses.some(({ terms }) =>
    terms.some(({ chosen, needs }) => chosen.length > 0 || !needs),
  );
  return hasClasses || isGoogleConnected;
}
