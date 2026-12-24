import { useState } from "react";
import { useSessions } from "~/context/CalendarContext";
import { formatBlockHours } from "../../utils/calendarUtils";
import { addDays, dayKey } from "../../utils/days";
import { placeOf } from "../../utils/places";
import { endOf, keyOf, startOf } from "../../utils/session";
import EventRow from "../EventRow";
import { LoadError } from "../ui/States";
import More from "./More";
import Part from "./Part";
import { dayLabel } from "./dayLabel";

/** Big courses have dozens in a week. */
const SHOWN = 4;

/** The office hours of the next seven days, to go to one of them. */
export default function ComingHelp({ courseId, number }: { courseId: number; number: string }) {
  const [isAll, setIsAll] = useState(false);
  const now = new Date();
  const { sessions, failed, retry } = useSessions(dayKey(now), dayKey(addDays(now, 7)));
  const coming = sessions
    .filter((session) => session.course_id === courseId && endOf(session) > now)
    .sort((a, b) => a.start.localeCompare(b.start));

  if (failed) return <LoadError onRetry={retry}>Could not load the next office hours.</LoadError>;
  if (coming.length === 0) return null;
  return (
    <Part title="Next office hours">
      <ul className="space-y-[3px]">
        {coming.slice(0, isAll ? undefined : SHOWN).map((session) => (
          <EventRow
            key={keyOf(session)}
            session={session}
            label={dayLabel(startOf(session))}
            title={formatBlockHours(startOf(session), endOf(session))}
          >
            {[session.title.replace(`${number} `, ""), placeOf(session.location).text].join(", ")}
          </EventRow>
        ))}
      </ul>
      {!isAll && <More count={coming.length - SHOWN} onClick={() => setIsAll(true)} />}
    </Part>
  );
}
