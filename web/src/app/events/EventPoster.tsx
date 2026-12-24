import OpenLink from "@components/OpenLink";
import { ClubLogo } from "@components/host/HostMark";
import Poster from "@components/event/Poster";
import { posterOf } from "@components/event/times";
import { formatBlockHours, formatDay } from "../utils/calendarUtils";
import { openOf } from "../utils/open";
import { endOf, hasHours, startOf } from "../utils/session";
import type { Listed } from "./days";
import { Going, lastDayOf, Overlaps } from "./Row";

export default function EventPoster({ session, overlap }: Listed) {
  const { title, host, host_id, logo } = session;
  const [start, end] = [startOf(session), endOf(session)];
  const isTimed = hasHours(session);
  const lastDay = lastDayOf(session);
  return (
    <li className="min-w-0">
      <OpenLink
        to={openOf(session)}
        className="block rounded-[3px] transition-transform duration-200 hover:-translate-y-[3px]"
      >
        <Poster
          event={posterOf(session)}
          mark={<ClubLogo id={host_id} name={host} logo={logo} size={25} />}
        />
        <span className="mt-[7px] block break-words text-[12.5px] leading-4 text-muted">
          <span className="sr-only">
            {title}, {formatDay(start)}
            {isTimed && `, ${formatBlockHours(start, end)}`},{" "}
          </span>
          {session.going && <Going />}
          {host}
          {lastDay && <span className="block">Until {lastDay}</span>}
          {overlap && <Overlaps session={overlap} />}
        </span>
      </OpenLink>
    </li>
  );
}
