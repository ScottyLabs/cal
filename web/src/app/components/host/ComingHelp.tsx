import { useState } from "react";
import { useSessions } from "~/context/CalendarContext";
import { formatBlockHours } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey } from "../../utils/days";
import { placeOf } from "../../utils/places";
import { endOf, keyOf, startOf } from "../../utils/session";
import { LoadError } from "../ui/States";
import More from "../ui/More";
import Part from "../ui/Part";
import { DateMark } from "../calendar/DayNumber";
import SessionRow from "../calendar/SessionRow";

/** Big courses have dozens in a week. */
const SHOWN = 4;

type Props = {
  courseId: number;
  number: string;
  /** The week above has what repeats, which leaves a review session and the like. */
  isOnce?: boolean;
};

/** The office hours of the next seven days, to go to one of them, or what is only once in four weeks. */
export default function ComingHelp({ courseId, number, isOnce = false }: Props) {
  const [isAll, setIsAll] = useState(false);
  const now = campusNow();
  const { sessions, failed, retry } = useSessions(
    dayKey(now),
    dayKey(addDays(now, isOnce ? 28 : 7)),
  );
  const coming = sessions
    .filter(
      (session) =>
        (session.course_id === courseId || session.cohost?.id === courseId) &&
        endOf(session) > now &&
        !(isOnce && session.repeats),
    )
    .sort((a, b) => a.start.localeCompare(b.start));

  if (failed) return <LoadError onRetry={retry}>Couldn't load office hours.</LoadError>;
  if (coming.length === 0) return null;
  return (
    <Part title={isOnce ? "Upcoming events" : "Upcoming office hours"}>
      <ul className="space-y-[3px]">
        {coming.slice(0, isAll ? undefined : SHOWN).map((session, i) => (
          <SessionRow
            key={keyOf(session)}
            sessions={[session]}
            when={
              <DateMark date={startOf(session)} above={coming[i - 1] && startOf(coming[i - 1]!)} />
            }
            title={formatBlockHours(startOf(session), endOf(session))}
          >
            {[session.title.replace(`${number} `, ""), placeOf(session.location).text].join(", ")}
          </SessionRow>
        ))}
      </ul>
      {!isAll && <More count={coming.length - SHOWN} onClick={() => setIsAll(true)} />}
    </Part>
  );
}
