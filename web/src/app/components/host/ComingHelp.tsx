import { type ReactNode, useState } from "react";
import { useSessions } from "~/context/CalendarContext";
import { formatBlockHours } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey } from "../../utils/days";
import { placeOf } from "../../utils/places";
import { endOf, keyOf, startOf } from "../../utils/session";
import type { HelpHours } from "../../utils/types";
import { LoadError } from "../ui/States";
import More from "../ui/More";
import Part from "../ui/Part";
import { DateMark } from "../calendar/DayNumber";
import { isOfficeHours } from "../calendar/names";
import SessionRow from "../calendar/SessionRow";

/** Big courses have dozens in a week. */
const SHOWN = 4;

type Props = {
  courseId: number;
  number: string;
  /** Those of a normal week, which the week above has. */
  help: HelpHours[];
  isPage: boolean;
  /** What comes after it, which waits until it is known whether there are any. */
  children: ReactNode;
};

/** Whether the course holds it as an event, and not as office hours or as what the week has already. */
export const isCourseEvent = (event: { title: string }, help: HelpHours[]) =>
  !isOfficeHours(event) && !help.some(({ title }) => title === event.title);

/** The office hours of the next seven days. Where there are usual ones, others in four weeks. */
export function useComingHelp(courseId: number, help: HelpHours[]) {
  const now = campusNow();
  const { sessions, ...rest } = useSessions(
    dayKey(now),
    dayKey(addDays(now, help.length > 0 ? 28 : 7)),
  );
  const coming = sessions
    .filter(
      (session) =>
        session.course_id === courseId &&
        endOf(session) > now &&
        !help.some(({ title }) => title === session.title) &&
        // Tutoring is held by an academic center.
        (session.host_id !== courseId || isOfficeHours(session)),
    )
    .sort((a, b) => a.start.localeCompare(b.start));
  return { coming, ...rest };
}

/** The dates, to go to one of them. */
export default function ComingHelp({ courseId, number, help, isPage, children }: Props) {
  const [isAll, setIsAll] = useState(false);
  const { coming, loading, failed, retry } = useComingHelp(courseId, help);

  if (loading) return null;
  return (
    <>
      {(failed || coming.length > 0) && (
        <div className={`mt-[26px] ${isPage ? "max-w-[520px]" : ""}`}>
          {failed ? (
            <LoadError onRetry={retry}>Couldn't load office hours.</LoadError>
          ) : (
            <Part title="Upcoming office hours">
              <ul className="space-y-[3px]">
                {coming.slice(0, isAll ? undefined : SHOWN).map((session, i) => (
                  <SessionRow
                    key={keyOf(session)}
                    sessions={[session]}
                    when={
                      <DateMark
                        date={startOf(session)}
                        above={coming[i - 1] && startOf(coming[i - 1]!)}
                      />
                    }
                    title={formatBlockHours(startOf(session), endOf(session))}
                  >
                    {[session.title.replace(`${number} `, ""), placeOf(session.location).text].join(
                      ", ",
                    )}
                  </SessionRow>
                ))}
              </ul>
              {!isAll && <More count={coming.length - SHOWN} onClick={() => setIsAll(true)} />}
            </Part>
          )}
        </div>
      )}
      {children}
    </>
  );
}
