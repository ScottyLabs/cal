import { Day } from "@components/calendar/DayPanel";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useWhenFree } from "../hooks/useWhenFree";
import { formatLongDay } from "../utils/calendarUtils";
import { campusNow } from "../utils/clock";
import { fromKey } from "../utils/days";
import AskForCourses from "./AskForCourses";
import { partOf } from "./days";

/** Beside all that is on: what the person goes to on that day, and which events fit between. */
export default function YourDay({ day }: { day: string }) {
  const { isWaitingForDates } = useCalendar();
  const { loading, failed } = useSchedule();
  const whenFree = useWhenFree();
  // The same days as the list, so nothing more is loaded.
  const found = useSessions(...partOf(day, campusNow()));
  const [weekday, date] = formatLongDay(fromKey(day)).split(", ");

  return (
    <section aria-label="Your day">
      <h2 className="title">Your {weekday}</h2>
      <p className="mb-3.5 mt-[3px] text-muted">{date}</p>
      {!loading && !failed && whenFree === "nothing" && <AskForCourses />}
      <Day
        day={day}
        isOwn
        {...found}
        loading={found.loading || isWaitingForDates || whenFree === "loading"}
      />
    </section>
  );
}
