import { useAuth } from "~/context/AuthContext";
import { useSessions } from "~/context/CalendarContext";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, startOfWeek } from "../../utils/days";
import { rangeOf } from "../../utils/plan";
import { hasHours, isHeldBy, overlapOf, type Session, startOf } from "../../utils/session";
import type { OrgSummary } from "../../utils/types";
import { LoadError } from "../ui/States";
import Part from "../ui/Part";
import About, { hasAbout } from "./About";
import ClubWeek from "./ClubWeek";
import { Lately, NoEvents } from "./ComingUp";
import HostPosters from "./HostPosters";
import { nextDay, sessionOf } from "./upcoming";

/** With fewer things in it, the posters say all that a week would. */
const WORTH_A_WEEK = 3;

/** What a club page has room for: what comes up as posters, the week of the next event where there is something to see in it, and beside them what the club is. */
export default function ClubPage({ org }: { org: OrgSummary }) {
  const { isSignedIn, dbUser } = useAuth();
  const { org_id, upcoming, past } = org;
  const canHost = org.yours || (dbUser?.is_site_admin === true && org.type !== "PERSON");
  // The next one that is at a time, and not a sale that runs for weeks.
  const timed = upcoming.find((series) => hasHours(sessionOf(series, org)));
  const now = startOfWeek(campusNow());
  const sunday = timed ? startOfWeek(nextDay(timed)) : now;
  const { sessions, failed, retry } = useSessions(
    timed ? dayKey(sunday) : "",
    dayKey(addDays(sunday, 7)),
    { isPublic: true },
  );
  const isTheirs = (other: Session) => isHeldBy(other, org_id) && other.kind !== "own";
  const known = sessions.filter((other) => isTheirs(other) && !other.canceled);
  const listed = upcoming
    .map((series) => sessionOf(series, org, sessions))
    .filter((other) => startOf(other) >= sunday && startOf(other) < addDays(sunday, 7));
  const events = (known.length > 0 ? known : listed).filter(hasHours);
  // What else is on matters beside one's own calendar.
  const others = isSignedIn ? sessions.filter((other) => !isTheirs(other)) : [];
  const hasWeek =
    events.length >= WORTH_A_WEEK || events.some((event) => !!overlapOf(event, others));

  return (
    <div className="host-columns">
      <div className="min-w-0">
        {upcoming.length > 0 || canHost ? (
          <HostPosters org={org} upcoming={upcoming} canHost={canHost} />
        ) : (
          <NoEvents org={org} />
        )}
        {failed && <LoadError onRetry={retry}>Couldn't load this week.</LoadError>}
        {hasWeek && (
          <Part
            title={
              sunday > now
                ? rangeOf({ first_day: dayKey(sunday), last_day: dayKey(addDays(sunday, 6)) })
                : "This week"
            }
          >
            <ClubWeek orgId={org_id} sunday={sunday} events={events} others={others} />
          </Part>
        )}
        <Lately past={past} />
      </div>
      {hasAbout(org) && (
        <div>
          <Part title="About">
            <About org={org} />
          </Part>
        </div>
      )}
    </div>
  );
}
