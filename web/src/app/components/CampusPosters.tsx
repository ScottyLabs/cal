"use client";

import Link from "next/link";
import { useResource } from "../hooks/useResource";
import { fetchCampusWeek } from "../utils/api/events";
import { daysFrom, fromKey } from "../utils/days";
import { toSession } from "../utils/event";
import { groupBy } from "../utils/helpers";
import { openOf, pathOf } from "../utils/open";
import { endOf, hasHours, keyOf, type Session, startOf } from "../utils/session";
import { formatDay, formatStart } from "../utils/calendarUtils";
import Poster from "./event/Poster";
import { ClubLogo } from "./host/HostMark";
import { Skeleton } from "./ui/States";

const period = (start: string) => {
  const days = daysFrom(fromKey(start), 7);
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric" })
    .formatRange(days[0]!, days.at(-1)!)
    .replace(/\s*\u2013\s*/gu, " - ");
};

function EventPoster({ session }: { session: Session }) {
  const { title, host, host_id, logo } = session;
  const start = startOf(session);
  const timed = hasHours(session);
  const name = [title, formatDay(start), ...(timed ? [formatStart(start)] : []), host].join(", ");
  return (
    <li>
      <Link href={pathOf(openOf(session))!} aria-label={name} className="group block rounded-[3px]">
        <Poster
          event={{ title, start, end: endOf(session), allDay: !timed }}
          mark={<ClubLogo id={host_id} name={host} logo={logo} size={26} />}
          className="transition-transform duration-200 group-hover:-translate-y-[3px]"
        />
        <span className="mt-[7px] block truncate text-[12.5px] text-muted">{host}</span>
      </Link>
    </li>
  );
}

/** A wall of what clubs and campus groups hold this week. Takes no space when there is nothing to show. */
export default function CampusPosters() {
  const { data: week, error } = useResource(fetchCampusWeek, "campus");
  if (error || week?.events.length === 0) return null;
  // Something that is on every day gets one poster.
  const sessions = groupBy(week?.events ?? [], ({ org_id, title }) => `${org_id} ${title}`).map(
    ([first]) => toSession(first!),
  );

  return (
    <section aria-label="On campus" aria-busy={!week} className="lg:pt-[13vh]">
      <h2 className="mb-3 flex items-baseline gap-[7px]">
        <span className="title">{week && period(week.start)}</span>
        {week && <span className="text-faint">On campus</span>}
      </h2>
      <ul className="grid grid-cols-2 gap-x-3.5 gap-y-4 md:grid-cols-[repeat(auto-fill,minmax(158px,1fr))]">
        {week
          ? sessions.map((session) => <EventPoster key={keyOf(session)} session={session} />)
          : Array.from({ length: 9 }, (_, index) => (
              <li key={index}>
                <Skeleton className="aspect-[4/5]" />
              </li>
            ))}
      </ul>
    </section>
  );
}
