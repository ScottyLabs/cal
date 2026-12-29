import { formatStart } from "../../utils/calendarUtils";
import { openOf } from "../../utils/open";
import { whereShort } from "../../utils/places";
import { belongsTo, hasHours, hostNames, type Session, startOf } from "../../utils/session";
import WhoAndWhere from "../event/WhoAndWhere";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import { courseNumber, fullName, helpName, hoursOf } from "./names";
import SessionRow from "./SessionRow";
import { useSectionName } from "./useSectionName";

type Props = {
  /** Several office hours that overlap are one row, which opens the course. */
  sessions: Session[];
  time: string;
  /** The row above has the same hours, which are then only said to a screen reader. */
  isSameTime?: boolean;
  /** What the person goes to at that time. */
  overlap?: Session;
};

/** Something on a day, with its time. */
export default function DayRow({ sessions, time, isSameTime, overlap }: Props) {
  const sectionName = useSectionName();
  const session = sessions[0]!;
  const { kind, going, host_id, host, logo } = session;
  const isCourse = kind === "class" || kind === "help";
  const number = courseNumber(session);

  let about = kind === "class" ? sectionName(session) : hostNames(session);
  if (kind === "help") about = helpName(sessions);
  const { start, end } = hoursOf(sessions);
  const until = hasHours(session) && end > start && formatStart(end);
  const hours = (
    <>
      <span className="text-muted">{time}</span>
      {until && (
        <>
          <span className="sr-only"> to </span>
          <span className="block">{until}</span>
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
      when={isSameTime ? <span className="sr-only">{hours}</span> : hours}
      mark={
        kind === "event" && !going && <ClubLogo id={host_id} name={host} logo={logo} size={30} />
      }
      title={title}
      name={isCourse ? fullName(sessions) : session.title}
      to={sessions.length > 1 ? { kind: "course", number } : openOf(session)}
      overlap={overlap}
      isOnDay
      canGo={sessions.length === 1 && (kind === "help" || kind === "event")}
    >
      <WhoAndWhere session={session} place={place}>
        {about.charAt(0).toUpperCase() + about.slice(1)}
      </WhoAndWhere>
    </SessionRow>
  );
}

/** Whether both rows would say the same time. */
export function isSameHours(some: Session[], others: Session[] = []) {
  if (others.length === 0) return false;
  const [a, b] = [hoursOf(some), hoursOf(others)];
  return a.start.getTime() === b.start.getTime() && a.end.getTime() === b.end.getTime();
}

export const timeOf = (session: Session, day: Date) =>
  hasHours(session) ? formatStart(startOf(session) < day ? day : startOf(session)) : "All day";
