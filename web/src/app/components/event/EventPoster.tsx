import Link from "next/link";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { openOf, pathOf } from "../../utils/open";
import { endOf, hasHours, type Session, startOf } from "../../utils/session";
import { ClubLogo } from "../host/HostMark";
import Poster from "./Poster";

type Props = {
  session: Session;
  /** Under the poster, where they are not all of one club. */ withHost?: boolean;
};

/** A poster that leads to the page of its event, on its date. */
export default function EventPoster({ session, withHost = false }: Props) {
  const { title, host, host_id, logo } = session;
  const start = startOf(session);
  const timed = hasHours(session);
  const name = [
    title,
    formatDay(start),
    ...(timed ? [formatStart(start)] : []),
    ...(withHost ? [host] : []),
  ].join(", ");
  return (
    <Link href={pathOf(openOf(session))!} aria-label={name} className="group block rounded-[3px]">
      <Poster
        event={{ title, start, end: endOf(session), allDay: !timed }}
        mark={<ClubLogo id={host_id} name={host} logo={logo} size={26} />}
        className="transition-transform duration-200 group-hover:-translate-y-[3px]"
      />
      {withHost && <span className="mt-[7px] block truncate text-[12.5px] text-muted">{host}</span>}
    </Link>
  );
}
