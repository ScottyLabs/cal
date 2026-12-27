import type { ReactNode } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { campusNow } from "../../utils/clock";
import type { EventPage } from "../../utils/types";
import { hasPage } from "../../utils/event";
import { whereOf } from "../../utils/places";
import { endOf, type Session } from "../../utils/session";
import Place from "../Place";
import { isOnMap } from "../place/PlaceMap";
import Icon, { type IconName } from "../ui/Icon";
import Coming from "./Coming";
import { fitOf } from "./fit";
import { LINK } from "./Host";
import { movedFrom, timesOf } from "./times";

export function Fact({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[22px_minmax(0,1fr)] items-start">
      <Icon name={icon} className="mt-px text-faint" />
      <div className="min-w-0 break-words text-muted">{children}</div>
    </div>
  );
}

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
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="tap block w-fit underline-offset-[3px] hover:text-ink hover:underline"
    >
      Join meeting
    </a>
  );
}

/** Those who run a club choose which of its events are in their own week. */
function InWeek({ session }: { session: Session }) {
  const { go } = useCalendar();
  const { going, every, repeats } = session;
  return (
    <button
      type="button"
      className={`${LINK} !flex w-fit`}
      onClick={() => void go({ session, going: !going, every: going ? every : !!repeats })}
    >
      {going ? "Remove from your calendar" : "Add to your calendar"}
    </button>
  );
}

type Props = {
  session: Session;
  /** What else is on that week, once that is known. */
  sessions?: Session[];
  page?: EventPage;
  isHosting: boolean;
  /** Under their own name, so that it is always in their week. */
  isOwn: boolean;
  /** Its title is the day and time, unless the host made the poster. */
  isPage: boolean;
};

/** When and where, how many go, and what else the person has then. */
export default function Facts({ session, sessions, page, isHosting, isOwn, isPage }: Props) {
  const { point } = useCalendar();
  const [day, hours] = timesOf(session);
  const withTime = !isPage || !!session.picture;
  const moved = movedFrom(session);
  const isWeekly = session.repeats === "weekly";
  const isOver = endOf(session) < campusNow();
  const place = whereOf(session);
  const fit = isOver || !sessions ? undefined : fitOf(session, sessions);

  return (
    <>
      {withTime && (
        <Fact icon="clock">
          <b className="block font-semibold text-ink">{day}</b>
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
      <Fact icon="pin">
        {place.kind === "unknown" ? (
          "Location TBA"
        ) : (
          <b className="font-semibold text-ink">
            <Place
              place={place}
              sourceUrl={page && hasPage(page) ? page.source_url! : undefined}
              isDrawn={isOnMap(place)}
            />
          </b>
        )}
        {page?.has_meeting && <Meeting page={page} />}
      </Fact>
      {page && <Coming page={page} session={session} />}
      {isHosting && (
        <Fact icon="fit">
          You're hosting
          {page && !isOwn && !isOver && <InWeek session={session} />}
        </Fact>
      )}
      {!isHosting && fit && (
        <Fact icon="fit">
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
