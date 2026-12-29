import OpenLink from "@components/OpenLink";
import { ClubLogo } from "@components/host/HostMark";
import Poster from "@components/event/Poster";
import PosterText from "@components/event/PosterText";
import { lastDayOf, posterOf } from "@components/event/times";
import WhereLine from "@components/event/WhereLine";
import { formatBlockHours, formatDay } from "../utils/calendarUtils";
import { openOf } from "../utils/open";
import { endOf, hasHours, hostNames, startOf } from "../utils/session";
import type { Listed } from "./days";
import { again, Overlaps, Said } from "./Row";

/** On the wall of all events, where each opens beside it. */
export default function WallPoster({ session, overlap }: Listed) {
  const { title, host, host_id, logo } = session;
  const [start, end] = [startOf(session), endOf(session)];
  const isTimed = hasHours(session);
  const lastDay = lastDayOf(session);
  return (
    <li className="min-w-0">
      <OpenLink
        to={openOf(session)}
        className="block rounded transition-transform duration-200 hover:-translate-y-[3px]"
      >
        <Poster
          event={posterOf(session)}
          mark={<ClubLogo id={host_id} name={host} logo={logo} size={25} />}
        />
        {session.picture && <PosterText session={session} />}
        <span
          className={`block break-words text-13 leading-4 text-muted ${session.picture ? "" : "mt-[7px]"}`}
        >
          {!session.picture && (
            <span className="sr-only">
              {title}, {formatDay(start)}
              {isTimed && `, ${formatBlockHours(start, end)}`},{" "}
            </span>
          )}
          <span className="block">
            <Said session={session} />
            {hostNames(session)}
          </span>
          <WhereLine session={session} otherwise={again(session)} />
          {lastDay && <span className="block">Until {lastDay}</span>}
          {overlap && <Overlaps session={overlap} />}
        </span>
      </OpenLink>
    </li>
  );
}
