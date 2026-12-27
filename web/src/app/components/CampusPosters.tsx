"use client";

import { useToday } from "../hooks/useNow";
import { useResource } from "../hooks/useResource";
import { fetchCampusWeek } from "../utils/api/events";
import { daysFrom, fromKey } from "../utils/days";
import { toSession } from "../utils/event";
import { groupBy } from "../utils/helpers";
import { keyOf } from "../utils/session";
import EventPoster from "./event/EventPoster";
import CampusTime from "./ui/CampusTime";
import { Skeleton } from "./ui/States";

const period = (start: string) => {
  const days = daysFrom(fromKey(start), 7);
  return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric" })
    .formatRange(days[0]!, days.at(-1)!)
    .replaceAll(/\s*\u2013\s*/gu, " - ");
};

/** A wall of what clubs and campus groups hold this week. Takes no space when there is nothing to show. */
export default function CampusPosters() {
  const { data: week, error } = useResource(fetchCampusWeek, useToday());
  if (error || week?.events.length === 0) return null;
  // Something that is on every day gets one poster.
  const sessions = groupBy(week?.events ?? [], ({ org_id, title }) => `${org_id} ${title}`).map(
    ([first]) => toSession(first!),
  );

  return (
    <section aria-label="On campus" aria-busy={!week} className="lg:pb-10 lg:pt-[13vh]">
      <h2 className="mb-3 flex items-baseline gap-[7px]">
        <span className="title">{week && period(week.start)}</span>
        {week && <span className="text-faint">On campus</span>}
        {week && <CampusTime />}
      </h2>
      <ul className="grid grid-cols-2 gap-x-3.5 gap-y-4 md:grid-cols-[repeat(auto-fill,minmax(158px,1fr))]">
        {week
          ? sessions.map((session) => (
              <li key={keyOf(session)}>
                <EventPoster session={session} withHost />
              </li>
            ))
          : Array.from({ length: 9 }, (_, index) => (
              <li key={index}>
                <Skeleton className="aspect-[4/5]" />
              </li>
            ))}
      </ul>
    </section>
  );
}
