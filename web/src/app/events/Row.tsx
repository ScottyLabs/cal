import { courseNumber, helpName } from "@components/calendar/names";
import { lastDayOf } from "@components/event/times";
import WhereLine from "@components/event/WhereLine";
import { ClubLogo, CourseNumber } from "@components/host/HostMark";
import Line from "@components/ui/Line";
import Row from "@components/ui/Row";
import { formatBlockHours } from "../utils/calendarUtils";
import { openOf } from "../utils/open";
import {
  belongsTo,
  endOf,
  hasHours,
  hostNames,
  nameOf,
  type Session,
  startOf,
} from "../utils/session";
import type { Help, Listed } from "./days";

export const ROWS =
  "mb-[18px] grid grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-x-[22px] last:mb-0 max-md:grid-cols-1 [&>li]:border-b [&>li]:border-line";

/** What the person said to it, if anything. */
export function Said({ session: { going, waiting } }: { session: Session }) {
  if (!going && !waiting) return null;
  return (
    <>
      <b className="font-bold">{waiting ? "On the waitlist" : "Going"}</b>,{" "}
    </>
  );
}

/** How often it is, for what comes again. */
export const again = ({ repeats }: Session) =>
  repeats ? (repeats === "weekly" ? "every week" : "more dates") : undefined;

export const Overlaps = ({ session }: { session: Session }) => (
  <span className="block text-now">Overlaps {nameOf(session)}</span>
);

/** "15-122", "Office hours, 5 - 7 PM" */
export function HelpRow({ session, more }: Help) {
  return (
    <Row
      isFlush
      to={openOf(session)}
      title={
        <CourseNumber
          id={belongsTo(session)}
          number={courseNumber(session)}
          size={17}
          className="block"
        />
      }
    >
      <Said session={session} />
      {helpName([session])}, {formatBlockHours(startOf(session), endOf(session))}
      {more > 0 && `, ${more} more`}
      <WhereLine session={session} />
    </Row>
  );
}

/** An event without its poster. */
export function EventRow({ session, overlap }: Listed) {
  const { title, host_id, host, logo } = session;
  const lastDay = lastDayOf(session);
  let hours = lastDay ? `until ${lastDay}` : "all day";
  if (hasHours(session)) hours = formatBlockHours(startOf(session), endOf(session));
  return (
    <Row
      isFlush
      to={openOf(session)}
      mark={<ClubLogo id={host_id} name={host} logo={logo} size={30} />}
      title={<span className="line-clamp-2">{title}</span>}
    >
      <Line end={hours}>
        <Said session={session} />
        {hostNames(session)}
      </Line>
      <WhereLine session={session} otherwise={again(session)} />
      {overlap && <Overlaps session={overlap} />}
    </Row>
  );
}
