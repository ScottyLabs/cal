import Link from "next/link";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { openOf, pathOf } from "../../utils/open";
import { hasHours, type Session, startOf } from "../../utils/session";
import { ClubLogo } from "../host/HostMark";
import Poster from "./Poster";
import PosterText from "./PosterText";
import { posterOf } from "./times";

type Props = {
  session: Session;
  /** Under the poster, where they are not all of one club. */
  withHost?: boolean;
  /** And how many go, for the people who host it. */
  note?: string;
};

/** A poster that leads to the page of its event, on its date. */
export default function EventPoster({ session, withHost = false, note }: Props) {
  const { title, host, host_id, logo } = session;
  const start = startOf(session);
  const timed = hasHours(session);
  const name = [
    title,
    formatDay(start),
    ...(timed ? [formatStart(start)] : []),
    ...(withHost ? [host] : []),
    ...(note ? [note] : []),
  ].join(", ");
  return (
    <Link href={pathOf(openOf(session))!} aria-label={name} className="group block rounded">
      <Poster
        event={posterOf(session)}
        mark={<ClubLogo id={host_id} name={host} logo={logo} size={26} />}
        className="transition-transform duration-200 group-hover:-translate-y-[3px]"
      />
      {session.picture && <PosterText session={session} />}
      {note && <span className="mt-[7px] block text-13 font-semibold">{note}</span>}
      {withHost && <span className="mt-[7px] block truncate text-13 text-muted">{host}</span>}
    </Link>
  );
}
