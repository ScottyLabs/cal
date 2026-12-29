import { type ReactNode, useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useSessions } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import { useKnowsWhenFree } from "../../hooks/useWhenFree";
import { addDays, dayKey } from "../../utils/days";
import { rhythmOf } from "../../utils/meetings";
import { whereText } from "../../utils/places";
import { hasHours, overlapOf, type Session, titleOf } from "../../utils/session";
import type { OrgSummary, Series } from "../../utils/types";
import EventPoster from "../event/EventPoster";
import NewPoster from "../event/NewPoster";
import { crowdText } from "../event/signUp";
import GoButton from "../GoButton";
import CampusTime from "../ui/CampusTime";
import More from "../ui/More";
import Part from "../ui/Part";
import { Skeleton } from "../ui/States";
import NextEvent from "./NextEvent";
import { inSpans, nextDay, sessionOf, SPAN } from "./upcoming";

/** Two rows on a laptop, with the empty one. */
const SHOWN = 9;
/** With no more than these, a club shows each large. A course has its week above them. */
const FEW = 2;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** For the people who host it: "40 of 40 signed up, 6 on the waitlist" or "12 going". Nothing while nobody does. For others what every list says. */
function countOf({ people, guest_list, crowd }: Series, session: Session) {
  if (!people) return capital(crowdText(session, crowd) ?? "");
  const { going, waiting, spots, is_listed } = people;
  const count = [
    (going > 0 || spots !== null) &&
      `${going} ${spots === null ? "" : `of ${spots} `}${guest_list ? "signed up" : "going"}`,
    waiting > 0 && `${waiting} on the waitlist`,
    !is_listed && "link only",
  ]
    .filter(Boolean)
    .join(", ");
  return capital(count);
}

/** Whether it fits. `sessions`: what else is on then. Nothing for what has no hours, or for someone of whom nobody knows when they are free. */
function fitText(session: Session, sessions: Session[], knowsWhenFree: boolean): ReactNode {
  if (session.going) return "You're going";
  if (session.waiting) return "On the waitlist";
  if (!hasHours(session)) return null;
  const overlap = overlapOf(session, sessions);
  if (overlap) return <span className="text-now">Overlaps {titleOf(overlap)}</span>;
  return knowsWhenFree && !session.is_far ? "You're free" : null;
}

type SpanProps = {
  org: OrgSummary;
  upcoming: Series[];
  /** Its first is the next of all. */ isNext: boolean;
  /** There are only a few. */ isLarge: boolean;
};

/** Those of the same weeks. Under each: whether it fits, how many go, how often and where. The next one has its "Go" there too. */
function Span({ org, upcoming, isNext, isLarge }: SpanProps) {
  const { isSignedIn } = useAuth();
  const knowsWhenFree = useKnowsWhenFree();
  const start = nextDay(upcoming[0]!);
  const { sessions, loading, failed } = useSessions(dayKey(start), dayKey(addDays(start, SPAN)));
  return upcoming.map((series, index) => {
    const session = sessionOf(series, org, sessions);
    const isFirst = isNext && index === 0;
    const count = countOf(series, session);
    const rhythm = rhythmOf(series);
    const about = (
      <p className="line-clamp-2 text-faint">
        {[rhythm && capital(rhythm), whereText(session)]
          .filter(Boolean)
          .join(", ")}
      </p>
    );
    // The calendar leaves out tutoring for a course the person does not follow.
    const hasGo = (isFirst || isLarge) && (!isSignedIn || sessions.includes(session));
    // "Going" is on the button then.
    const isSaid = isSignedIn && !failed && !(hasGo && session.going);
    const text = loading ? (
      <Skeleton className="my-[3px] h-3 w-20" />
    ) : (
      fitText(session, sessions, knowsWhenFree)
    );
    const key = `${series.event_id}/${series.start_datetime}`;
    if (isLarge) {
      return (
        <NextEvent
          key={key}
          series={series}
          session={session}
          of={org.org_id}
          count={count}
          fit={isSaid ? text : isSignedIn && !failed && <br />}
          hasGo={hasGo}
          isWaiting={isSignedIn && loading}
        />
      );
    }
    const fit = isSaid && text && (
      <div className={isFirst ? "font-semibold text-ink" : ""}>{text}</div>
    );
    return (
      <li key={key} className="min-w-0">
        <EventPoster session={session} of={series.host ? undefined : org.org_id} />
        <div className="mt-2 break-words text-13 leading-[18px] text-muted">
          <div
            className={`flex items-center gap-2 ${hasGo || (isFirst && loading) ? "min-h-8 max-md:min-h-10" : ""}`}
          >
            <div className="min-w-0 flex-1">
              {isFirst && fit}
              {count && <p className={isFirst && fit ? "" : "font-semibold text-ink"}>{count}</p>}
              {!isFirst && fit}
              {!(count || fit) && about}
            </div>
            {hasGo && <GoButton session={session} name={session.title} />}
          </div>
          {(count || fit) && about}
          {/* Its line stays, or the posters below would move up. */}
          {isSignedIn && !fit && <div aria-hidden className="h-[18px]" />}
        </div>
      </li>
    );
  });
}

type Props = {
  org: OrgSummary;
  upcoming: Series[];
  /** After the last one is an empty poster, for the next event. */
  canHost?: boolean;
  title?: string;
};

/** What a course or club holds next, as posters. */
export default function HostPosters({
  org,
  upcoming,
  canHost = false,
  title = "Upcoming events",
}: Props) {
  const { start } = useDraft();
  const [isAll, setIsAll] = useState(false);
  const { org_id, name, type } = org;
  if (upcoming.length === 0 && !canHost) return null;
  const isLarge = type !== "COURSE" && upcoming.length > 0 && upcoming.length <= FEW;
  const posters = inSpans(upcoming.slice(0, isAll ? undefined : SHOWN), SPAN).map((span, index) => (
    <Span
      key={span[0]!.event_id}
      org={org}
      upcoming={span}
      isNext={index === 0}
      isLarge={isLarge}
    />
  ));
  return (
    <Part title={title} note={upcoming.length > 0 && <CampusTime />}>
      {isLarge && <ul className="mb-8 grid gap-8 last:mb-0">{posters}</ul>}
      <ul className="host-posters empty:hidden">
        {!isLarge && posters}
        {canHost && (
          <li>
            <NewPoster
              onClick={() =>
                start(
                  type === "PERSON"
                    ? undefined
                    : { org_id: String(org_id), organization_name: name },
                )
              }
            />
          </li>
        )}
      </ul>
      {!isAll && <More count={upcoming.length - SHOWN} onClick={() => setIsAll(true)} />}
    </Part>
  );
}
