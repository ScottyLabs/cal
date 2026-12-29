import Link from "next/link";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { openOf, pathOf } from "../../utils/open";
import { hasHours, hostNames, type Session, startOf } from "../../utils/session";
import Poster from "./Poster";
import PosterMark from "./PosterMark";
import PosterText from "./PosterText";
import { posterOf } from "./times";

type Props = {
  session: Session;
  /** The id of the course or club that they are all of, which only says who else holds it. */
  of?: number;
  /** Its day and title are beside it, also when the host made the poster. */
  isAlone?: boolean;
};

/** A poster that leads to the page of its event, on its date. */
export default function EventPoster({ session, of, isAlone }: Props) {
  const { title, host, host_id, logo, cohost } = session;
  const other = of === host_id ? cohost?.name : host;
  const under = of === undefined ? hostNames(session) : other && `with ${other}`;
  const start = startOf(session);
  const timed = hasHours(session);
  const name = [
    title,
    formatDay(start),
    ...(timed ? [formatStart(start)] : []),
    ...(under ? [under] : []),
  ].join(", ");
  return (
    <Link href={pathOf(openOf(session))!} aria-label={name} className="group block rounded">
      <Poster
        event={posterOf(session)}
        mark={<PosterMark id={host_id} name={host} logo={logo} />}
        className="transition-transform duration-200 group-hover:-translate-y-[3px]"
      />
      {session.picture && !isAlone && <PosterText session={session} />}
      {under && <span className="mt-[7px] block truncate text-13 text-muted">{under}</span>}
    </Link>
  );
}
