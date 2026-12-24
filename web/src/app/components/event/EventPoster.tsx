import Link from "next/link";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { openOf, pathOf } from "../../utils/open";
import { endOf, hasHours, type Session, startOf } from "../../utils/session";
import { ClubLogo } from "../host/HostMark";
import Poster from "./Poster";

/** A poster that leads to the page of its event, on its date. */
export default function EventPoster({ session }: { session: Session }) {
  const { title, host, host_id, logo } = session;
  const start = startOf(session);
  const timed = hasHours(session);
  return (
    <Link
      href={pathOf(openOf(session))!}
      aria-label={[title, formatDay(start), ...(timed ? [formatStart(start)] : [])].join(", ")}
      className="group block rounded-[3px]"
    >
      <Poster
        event={{ title, start, end: endOf(session), allDay: !timed }}
        mark={<ClubLogo id={host_id} name={host} logo={logo} size={26} />}
        className="transition-transform duration-200 group-hover:-translate-y-[3px]"
      />
    </Link>
  );
}
