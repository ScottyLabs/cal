import { useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useSessions } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import { useSchedule } from "~/context/ScheduleContext";
import { formatBlockHours, formatDay } from "../../utils/calendarUtils";
import { campusNow, clockName } from "../../utils/clock";
import { addDays, dayKey, startOfWeek } from "../../utils/days";
import { rhythmOf } from "../../utils/meetings";
import { whereText } from "../../utils/places";
import {
  endOf,
  hasHours,
  isHeldBy,
  overlapOf,
  type Session,
  startOf,
  titleOf,
} from "../../utils/session";
import type { OrgSummary, Series } from "../../utils/types";
import GoButton from "../GoButton";
import EventPoster from "../event/EventPoster";
import { LoadError } from "../ui/States";
import About, { hasAbout } from "./About";
import ClubWeek from "./ClubWeek";
import { Lately } from "./ComingUp";
import More from "./More";
import NewPoster from "../event/NewPoster";
import { nextDay, sessionOf } from "./upcoming";

const SHOWN = 10;

/** "Saturday", or "Mon, Jan 18" when it is more than a week away. */
const dayOf = (date: Date) =>
  date < addDays(campusNow(), 6)
    ? date.toLocaleDateString("en-US", { weekday: "long" })
    : formatDay(date);

type NextProps = {
  session: Session;
  /** What else is that week, when it is known. */
  sessions?: Session[];
  rhythm?: string;
  canGo: boolean;
};

function Next({ session, sessions, rhythm, canGo }: NextProps) {
  const overlap = overlapOf(session, sessions ?? []);
  const start = startOf(session);
  const place = whereText(session);
  const zone = hasHours(session) && clockName(start, session.timezone);
  return (
    <section>
      <h2>Next</h2>
      <strong>{session.title}</strong>
      <p>
        {dayOf(start)}
        {hasHours(session) && `, ${formatBlockHours(start, endOf(session))}`}
        {zone && ` ${zone}`}
      </p>
      {rhythm && <p>{rhythm.charAt(0).toUpperCase() + rhythm.slice(1)}</p>}
      {place && <p>{place}</p>}
      {sessions && hasHours(session) && (
        <p className={overlap && !session.going ? "text-now" : "text-faint"}>
          {session.going
            ? "On your calendar"
            : overlap
              ? `Overlaps ${titleOf(overlap)}`
              : "You're free"}
        </p>
      )}
      {canGo && (
        <div className="mt-2.5 flex">
          <GoButton session={session} name={session.title} isLarge />
        </div>
      )}
    </section>
  );
}

/** Under its poster, for the people who host it: "40 of 40, 6 waiting" or "34 going". */
function noteOf({ people }: Series) {
  if (!people) return;
  const { going, waiting, spots, is_listed } = people;
  return [
    spots === null ? `${going} going` : `${going} of ${spots}`,
    ...(waiting > 0 ? [`${waiting} waiting`] : []),
    ...(is_listed ? [] : ["link only"]),
  ].join(", ");
}

/** What a club page has room for: the week of its next event, and all that comes up as posters. */
export default function ClubPage({ org }: { org: OrgSummary }) {
  const { followed } = useSchedule();
  const { isSignedIn, dbUser } = useAuth();
  const { start: host } = useDraft();
  const [isAll, setIsAll] = useState(false);
  const { org_id, upcoming, past } = org;
  const first = upcoming[0];
  const isPerson = org.type === "PERSON";
  const canHost = org.yours || (dbUser?.is_site_admin === true && !isPerson);
  // The next one that is at a time, and not a sale that runs for weeks.
  const timed = upcoming.find((series) => hasHours(sessionOf(series, org)));
  const sunday = startOfWeek(timed ? nextDay(timed) : campusNow());
  const [start, end] = [sunday, addDays(sunday, 7)];
  const { sessions, loading, failed, retry } = useSessions(dayKey(start), dayKey(end), {
    isPublic: true,
  });
  const next = timed ?? first;
  const session = next && sessionOf(next, org, sessions);
  const isTheirs = (other: Session) => isHeldBy(other, org_id) && other.kind !== "own";
  const known = sessions.filter(isTheirs);
  const listed = upcoming
    .map((series) => sessionOf(series, org, sessions))
    .filter((other) => startOf(other) >= start && startOf(other) < end);
  const events = (known.length > 0 ? known : listed).filter(hasHours);

  return (
    <>
      <div className="host-columns">
        <div className="min-w-0">
          {failed && <LoadError onRetry={retry}>Couldn't load this week.</LoadError>}
          {timed && (
            <ClubWeek
              orgId={org_id}
              sunday={sunday}
              events={events}
              // What else is on matters beside one's own calendar.
              others={isSignedIn ? sessions.filter((other) => !isTheirs(other)) : []}
            />
          )}
          {!first && (
            <p className="max-w-[520px] text-20 leading-[27px] text-muted">
              No upcoming events
              {!followed.has(org_id) && !isPerson && (
                <>
                  <br />
                  Follow to see new events on your calendar.
                </>
              )}
            </p>
          )}
          {!first && <Lately past={past} />}
        </div>
        <div className="host-aside">
          {session && (
            <Next
              session={session}
              sessions={isSignedIn && !loading && !failed ? sessions : undefined}
              rhythm={rhythmOf(next)}
              canGo={!isSignedIn || sessions.includes(session)}
            />
          )}
          {hasAbout(org) && (
            <section>
              <h2>About</h2>
              <About org={org} size="page" />
            </section>
          )}
        </div>
      </div>
      {(first || canHost) && (
        <section className="mt-[26px]">
          <h2 className="heading mb-3.5">Upcoming events</h2>
          <ul className="host-posters">
            {upcoming.slice(0, isAll ? undefined : SHOWN).map((series) => (
              <li key={`${series.event_id}/${series.start_datetime}`}>
                <EventPoster session={sessionOf(series, org)} note={noteOf(series)} />
              </li>
            ))}
            {canHost && (
              <li>
                <NewPoster
                  onClick={() =>
                    host(
                      isPerson
                        ? undefined
                        : { org_id: String(org_id), organization_name: org.name },
                    )
                  }
                />
              </li>
            )}
          </ul>
          {!isAll && <More count={upcoming.length - SHOWN} onClick={() => setIsAll(true)} />}
        </section>
      )}
      {first && <Lately past={past} />}
    </>
  );
}
