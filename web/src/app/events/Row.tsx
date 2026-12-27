import type { ReactNode } from "react";
import OpenLink from "@components/OpenLink";
import { courseNumber, helpName } from "@components/calendar/names";
import { ClubLogo, CourseNumber } from "@components/host/HostMark";
import { formatBlockHours, formatDay } from "../utils/calendarUtils";
import { openOf } from "../utils/open";
import { belongsTo, endOf, hasHours, nameOf, type Session, startOf } from "../utils/session";
import type { Help, Listed } from "./days";

export const ROWS =
  "mb-[18px] grid grid-cols-[repeat(auto-fill,minmax(min(100%,210px),1fr))] gap-x-[22px] last:mb-0 max-md:grid-cols-1";

/** What the person said to it, if anything. */
export function Said({ session: { going, waiting } }: { session: Session }) {
  if (!going && !waiting) return null;
  return (
    <>
      <b className="font-bold">{waiting ? "On the waitlist" : "Going"}</b>,{" "}
    </>
  );
}

export const Overlaps = ({ session }: { session: Session }) => (
  <span className="block text-now">Overlaps {nameOf(session)}</span>
);

/** Of an event that is not over on the day it starts. */
export function lastDayOf(session: Session) {
  const last = formatDay(new Date(endOf(session).getTime() - 1));
  return !hasHours(session) && last !== formatDay(startOf(session)) ? last : undefined;
}

type RowProps = { session: Session; mark?: ReactNode; children: ReactNode };

function Row({ session, mark, children }: RowProps) {
  return (
    <li className="border-b border-line">
      <OpenLink
        to={openOf(session)}
        className="flex h-full items-center gap-[11px] rounded py-[7px] text-13 leading-[15px] text-muted hover:text-ink"
      >
        {mark}
        <span className="min-w-0">{children}</span>
      </OpenLink>
    </li>
  );
}

/** "15-122", "Office hours, 5 - 7 PM" */
export function HelpRow({ session, more }: Help) {
  return (
    <Row session={session}>
      <CourseNumber
        id={belongsTo(session)}
        number={courseNumber(session)}
        size={17}
        className="block"
      />
      <Said session={session} />
      {helpName([session])}, {formatBlockHours(startOf(session), endOf(session))}
      {more > 0 && `, ${more} more`}
    </Row>
  );
}

/** An event without its poster. */
export function EventRow({ session, overlap }: Listed) {
  const lastDay = lastDayOf(session);
  return (
    <Row
      session={session}
      mark={<ClubLogo id={session.host_id} name={session.host} logo={session.logo} size={28} />}
    >
      <span className="line-clamp-2 font-semibold text-ink">{session.title}</span>
      <Said session={session} />
      {hasHours(session) && formatBlockHours(startOf(session), endOf(session))}
      {!hasHours(session) && (lastDay ? `Until ${lastDay}` : "All day")}
      {overlap && <Overlaps session={overlap} />}
    </Row>
  );
}
