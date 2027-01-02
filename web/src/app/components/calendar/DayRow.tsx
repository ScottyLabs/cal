import type { ReactNode } from "react";
import { formatStart } from "../../utils/calendarUtils";
import { openOf } from "../../utils/open";
import { whereShort } from "../../utils/places";
import { belongsTo, hasHours, type Session, startOf } from "../../utils/session";
import WhereAndWho from "../event/WhereAndWho";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import { courseNumber, fullName, helpName, hoursOf } from "./names";
import SessionRow from "./SessionRow";
import { useSectionName } from "./useSectionName";

type Props = {
  /** Several office hours that overlap are one row, which opens the course. */
  sessions: Session[];
  time: string;
  /** In place of the logo of who holds it. */
  mark?: ReactNode;
  /** What the person goes to at that time. */
  overlap?: Session;
};

/** Something on a day, with its time. */
export default function DayRow({ sessions, time, mark, overlap }: Props) {
  const sectionName = useSectionName();
  const session = sessions[0]!;
  const { kind, going, every, host_id, host, logo } = session;
  const isCourse = kind === "class" || kind === "help";
  const number = courseNumber(session);

  let what = kind === "class" ? sectionName(session) : undefined;
  if (kind === "help") what = helpName(sessions);
  const { start, end } = hoursOf(sessions);
  const until = hasHours(session) && end > start && formatStart(end);
  const hours = (
    <>
      <span className="text-ink">{time}</span>
      {until && (
        <>
          <span className="sr-only"> to </span>
          <span className="block text-11 leading-[14px]">{until}</span>
        </>
      )}
    </>
  );
  const places = new Set(sessions.map(whereShort));
  const place = places.size === 1 ? [...places][0]! : "";

  let title;
  if (isCourse) {
    title = going ? (
      <span className="num block text-15 leading-[17px] max-md:text-17 max-md:leading-[18px]">
        {number}
      </span>
    ) : (
      <CourseNumber id={belongsTo(session)} number={number} size={16} className="block" />
    );
  }
  return (
    <SessionRow
      sessions={sessions}
      when={hours}
      mark={
        mark ??
        (kind === "event" && !going && <ClubLogo id={host_id} name={host} logo={logo} size={30} />)
      }
      title={title}
      name={isCourse ? fullName(sessions) : session.title}
      to={sessions.length > 1 ? { kind: "course", number } : openOf(session)}
      overlap={overlap}
      isOnDay
      canGo={sessions.length === 1 && kind !== "own" && (kind !== "class" || every)}
    >
      <WhereAndWho
        session={session}
        place={place}
        what={what && what.charAt(0).toUpperCase() + what.slice(1)}
      />
    </SessionRow>
  );
}

export const timeOf = (session: Session, day: Date) =>
  hasHours(session) ? formatStart(startOf(session) < day ? day : startOf(session)) : "All day";
