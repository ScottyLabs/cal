import type { ReactNode } from "react";
import { useAuth } from "~/context/AuthContext";
import { useSessions } from "~/context/CalendarContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { campusNow } from "../../utils/clock";
import { addDays, dayKey, startOfWeek } from "../../utils/days";
import { rangeOf } from "../../utils/plan";
import { hasHours, isHeldBy, overlapOf, type Session, startOf } from "../../utils/session";
import type { OrgSummary } from "../../utils/types";
import Button from "../ui/Button";
import { LoadError } from "../ui/States";
import Part from "../ui/Part";
import About, { hasAbout } from "./About";
import ClubWeek from "./ClubWeek";
import { Lately, NoEvents } from "./ComingUp";
import HostPosters from "./HostPosters";
import SimilarClubs from "./SimilarClubs";
import { nextDay, sessionOf } from "./upcoming";

/** With fewer things in it, the posters say all that a week would. */
const WORTH_A_WEEK = 3;

type Props = {
  org: OrgSummary;
  /** Who keeps it right, which comes last. */
  status: ReactNode;
};
type PartProps = Props & { canHost: boolean };

/** One with nothing planned begins with who it is. */
function QuietClub({ org, canHost, status }: PartProps) {
  const { show } = useOpen();
  const isTheirs = canHost && org.type !== "PERSON";
  return (
    <div className="host-columns">
      <div className="min-w-0 max-w-[620px]">
        {org.type !== "PERSON" && (
          <About org={org} lead="page">
            {isTheirs && !org.description && (
              <Button variant="outline" onClick={() => show({ kind: "manage", id: org.org_id })}>
                Add a description
              </Button>
            )}
          </About>
        )}
        <div className="mt-[34px] first:mt-0">
          {canHost ? <HostPosters org={org} upcoming={[]} canHost /> : <NoEvents org={org} />}
        </div>
        <Lately past={org.past} />
        {status}
      </div>
      {org.type === "CLUB" && (
        <div>
          <SimilarClubs org={org} />
        </div>
      )}
    </div>
  );
}

/** What a club page has room for: what comes up as posters, the week of the next event where there is something to see in it, and beside them what the club is. */
function PlannedClub({ org, canHost, status }: PartProps) {
  const { isSignedIn } = useAuth();
  const isMobile = useIsMobile();
  const { org_id, upcoming, past } = org;
  // The next one that is at a time, and not a sale that runs for weeks.
  const timed = upcoming.find((series) => hasHours(sessionOf(series, org)));
  const now = startOfWeek(campusNow());
  const sunday = timed ? startOfWeek(nextDay(timed)) : now;
  const { sessions, loading, failed, retry } = useSessions(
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
  // Until then nobody knows whether the week is there, and what is below it waits.
  const isSettled = !timed || !loading;
  const hasWeek =
    events.length >= WORTH_A_WEEK || events.some((event) => !!overlapOf(event, others));

  return (
    <div className="host-columns">
      <div className="min-w-0">
        <HostPosters org={org} upcoming={upcoming} canHost={canHost} />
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
        {isSettled && <Lately past={past} />}
        {isSettled && !isMobile && status}
      </div>
      {hasAbout(org) && (isSettled || !isMobile) && (
        <div>
          <Part title="About">
            <About org={org} />
          </Part>
        </div>
      )}
      {isSettled && isMobile && status}
    </div>
  );
}

export default function ClubPage(props: Props) {
  const { dbUser } = useAuth();
  const { yours, type, upcoming } = props.org;
  const canHost = yours || (dbUser?.is_site_admin === true && type !== "PERSON");
  const Club = upcoming.length > 0 ? PlannedClub : QuietClub;
  return <Club {...props} canHost={canHost} />;
}
