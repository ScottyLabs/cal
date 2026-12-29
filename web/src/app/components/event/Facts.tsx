import { useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { useWhenFree } from "../../hooks/useWhenFree";
import { campusNow } from "../../utils/clock";
import type { EventPage } from "../../utils/types";
import { hasPage } from "../../utils/event";
import { whereOf } from "../../utils/places";
import { hasHours, keyOf, overAt, saidYes, type Session } from "../../utils/session";
import Place from "../Place";
import { isOnMap } from "../place/PlaceMap";
import Fact from "../ui/Fact";
import { Skeleton } from "../ui/States";
import Coming from "./Coming";
import { fitOf } from "./fit";
import { quietLink } from "../ui/links";
import { movedFrom, timesOf } from "./times";
import { point } from "../../hooks/usePointed";

/** "Moved from 5 PM", and what the host said about that. */
function Moved({ text, message }: { text: string; message?: string | null }) {
  return (
    <>
      <span className="block text-now">{text}</span>
      {message && <span className="block whitespace-pre-line">"{message}"</span>}
    </>
  );
}

/** The link of an online meeting, for those who go. */
function Meeting({ page: { meeting_url: url } }: { page: EventPage }) {
  if (!url) return <span className="block">The meeting link will be here once you're going</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={`${quietLink} !flex w-fit`}>
      Join meeting
    </a>
  );
}

type Props = {
  session: Session;
  /** What else is on that week, once that is known. */
  sessions?: Session[];
  isWeekLoading: boolean;
  page?: EventPage;
  isHosting: boolean;
  /** Its title is the day and time, unless the host made the poster. */
  isPage: boolean;
};

/** When and where, how many go, and what else the person has then. */
export default function Facts(props: Props) {
  const { session, sessions, isWeekLoading, page, isHosting, isPage } = props;
  const [day, hours] = timesOf(session);
  const withTime = !isPage || !!session.picture;
  const moved = movedFrom(session);
  const isWeekly = session.repeats === "weekly";
  const isOver = overAt(session) < campusNow();
  const place = whereOf(session);
  const whenFree = useWhenFree();
  const { loading: isStarting } = useSchedule();
  const fitWith = (one: Session) =>
    isOver || !sessions ? undefined : fitOf(one, sessions, whenFree === "known");
  const fit = fitWith(session);
  // Pressing "Go" does not move the button: the line keeps its place, and whoever went before gets none.
  const [opened, setOpened] = useState({ key: keyOf(session), going: session.going });
  if (opened.key !== keyOf(session)) {
    setOpened({ key: keyOf(session), going: session.going });
  }
  const isKept = !fit && !opened.going && !!fitWith({ ...session, going: false });
  // Its line is there from the beginning, so that the buttons below do not move.
  const isFitLoading =
    !fit &&
    (whenFree === "loading" || (isWeekLoading && (isStarting || whenFree === "known"))) &&
    !isOver &&
    !saidYes(session) &&
    hasHours(session);

  return (
    <>
      {withTime && (
        <Fact icon="clock" title={day}>
          {hours}
          {isWeekly && ", every week"}
          {moved && <Moved text={moved} message={page?.date.moved_message} />}
        </Fact>
      )}
      {!withTime && (isWeekly || moved) && (
        <Fact icon="clock">
          {isWeekly && "Every week"}
          {moved && <Moved text={moved} message={page?.date.moved_message} />}
        </Fact>
      )}
      <Fact
        icon="pin"
        title={
          place.kind !== "unknown" && (
            <Place
              place={place}
              sourceUrl={page && hasPage(page) ? page.source_url! : undefined}
              isDrawn={isOnMap(place)}
            />
          )
        }
      >
        {place.kind === "unknown" && "Location TBA"}
        {page?.has_meeting && <Meeting page={page} />}
      </Fact>
      {page && <Coming page={page} session={session} />}
      {!isHosting && isFitLoading && (
        <Fact>
          <Skeleton className="my-0.5 h-3.5 w-20" />
        </Fact>
      )}
      {!isHosting && isKept && (
        <Fact>
          <span aria-hidden className="invisible">
            You're free
          </span>
        </Fact>
      )}
      {!isHosting && fit && (fit.overlap || !opened.going) && (
        <Fact>
          <span
            className={fit.overlap ? "text-now" : ""}
            onMouseEnter={() => fit.overlap && point(fit.overlap)}
            onMouseLeave={() => point()}
          >
            {fit.text}
          </span>
        </Fact>
      )}
    </>
  );
}
