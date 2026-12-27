import { Day } from "@components/calendar/DayPanel";
import Button from "@components/ui/Button";
import { Empty } from "@components/ui/States";
import { useAuth } from "~/context/AuthContext";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { formatLongDay } from "../utils/calendarUtils";
import { campusNow } from "../utils/clock";
import { fromKey } from "../utils/days";
import { useSetup } from "../utils/setup";
import { partOf } from "./days";

/** Beside all that is on: what the person goes to on that day, and which events fit between. */
export default function YourDay({ day }: { day: string }) {
  const { isSignedIn, signIn } = useAuth();
  const { isWaitingForDates } = useCalendar();
  const { courses, loading, failed } = useSchedule();
  const { go } = useSetup();
  // The same days as the list, so nothing more is loaded.
  const found = useSessions(...partOf(day, campusNow()));
  const [weekday, date] = formatLongDay(fromKey(day)).split(", ");
  const hasNoCourses = !loading && !failed && courses.length === 0;

  return (
    <section aria-label="Your day">
      <h2 className="title">Your {weekday}</h2>
      <p className="mb-3.5 mt-[3px] text-muted">{date}</p>
      {!isSignedIn && (
        <Empty action={<Button onClick={() => signIn("/events")}>Sign in</Button>}>
          Sign in to see which events fit your schedule.
        </Empty>
      )}
      {isSignedIn && hasNoCourses && (
        <Empty action={<Button onClick={() => go("add")}>Add your courses</Button>}>
          Add your courses to see which events fit your schedule.
        </Empty>
      )}
      {isSignedIn && (
        <Day day={day} isOwn {...found} loading={found.loading || isWaitingForDates} />
      )}
    </section>
  );
}
