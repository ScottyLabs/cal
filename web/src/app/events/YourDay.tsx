import { Day } from "@components/calendar/DayPanel";
import DayPoster from "@components/day/DayPoster";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useWhenFree } from "../hooks/useWhenFree";
import { formatLongDay } from "../utils/calendarUtils";
import { campusNow } from "../utils/clock";
import { fromKey } from "../utils/days";
import { partOf } from "./days";

/** Beside all that is on: what the person goes to on that day, and which events fit between. */
export default function YourDay({ day }: { day: string }) {
  const { isWaitingForDates } = useCalendar();
  const { loading, failed } = useSchedule();
  const whenFree = useWhenFree();
  // The same days as the list, so nothing more is loaded.
  const found = useSessions(...partOf(day, campusNow()));
  const [weekday] = formatLongDay(fromKey(day)).split(", ");

  return (
    <section aria-label="Your day">
      <h2 className="sr-only">Your {weekday}</h2>
      <DayPoster
        day={day}
        sessions={found.sessions}
        isLoading={loading || failed || found.loading || isWaitingForDates}
        withDate
        className="-mx-5 -mt-[17px] mb-4 !w-[calc(100%+40px)]"
      />
      <Day
        day={day}
        isOwn
        {...found}
        loading={found.loading || isWaitingForDates || whenFree === "loading"}
      />
    </section>
  );
}
