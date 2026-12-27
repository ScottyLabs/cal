import type { ReactNode } from "react";
import { useCalendar } from "~/context/CalendarContext";
import type { EventPage } from "../../utils/types";
import { hasPage } from "../../utils/event";
import { placeOf } from "../../utils/places";
import { endOf, type Session } from "../../utils/session";
import Place from "../Place";
import Icon, { type IconName } from "../ui/Icon";
import { fitOf } from "./fit";
import { movedFrom, timesOf } from "./times";

export function Fact({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[22px_minmax(0,1fr)] items-start">
      <Icon name={icon} className="mt-px text-faint" />
      <div className="min-w-0 break-words text-muted">{children}</div>
    </div>
  );
}

/** How many go on this date. The page may be older than the answer of the person. */
function countOf(page: EventPage, session: Session) {
  if (page.going === null || !page.you) return page.going;
  return page.going + Number(session.going) - Number(page.you.going);
}

type Props = {
  session: Session;
  /** What else is on that week, once that is known. */
  sessions?: Session[];
  page?: EventPage;
  isHosting: boolean;
  /** Its title is the day and time, unless the host made the poster. */
  isPage: boolean;
};

/** When and where, how many go, and what else the person has then. */
export default function Facts({ session, sessions, page, isHosting, isPage }: Props) {
  const { point } = useCalendar();
  const [day, hours] = timesOf(session);
  const withTime = !isPage || !!session.picture;
  const moved = movedFrom(session);
  const isWeekly = session.repeats === "weekly";
  const isOver = endOf(session) < new Date();
  const isPlaceKnown = placeOf(session.location, session.campus).kind !== "unknown";
  const going = page && countOf(page, session);
  const fit = isOver || !sessions ? undefined : fitOf(session, sessions);

  return (
    <>
      {withTime && (
        <Fact icon="clock">
          <b className="block font-semibold text-ink">{day}</b>
          {hours}
          {isWeekly && ", every week"}
          {moved && <span className="block text-now">{moved}</span>}
        </Fact>
      )}
      {!withTime && (isWeekly || moved) && (
        <Fact icon="clock">
          {isWeekly && "Every week"}
          {moved && <span className="block text-now">{moved}</span>}
        </Fact>
      )}
      <Fact icon="pin">
        {isPlaceKnown ? (
          <b className="font-semibold text-ink">
            <Place
              location={session.location}
              campus={session.campus}
              sourceUrl={page && hasPage(page) ? page.source_url! : undefined}
            />
          </b>
        ) : (
          "Location TBA"
        )}
      </Fact>
      {!!going && !isOver && (
        <Fact icon="people">
          <b className="font-semibold">{going} going</b>
          {!!page.first_time &&
            `, ${page.first_time} first-timer${page.first_time === 1 ? "" : "s"}`}
        </Fact>
      )}
      {isHosting
        ? // A page has that at its top.
          !isPage && <Fact icon="fit">You're hosting</Fact>
        : fit && (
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
