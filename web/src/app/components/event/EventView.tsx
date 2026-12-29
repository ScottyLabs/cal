"use client";

import { type ReactNode, useEffect } from "react";
import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { formatLongDay } from "../../utils/calendarUtils";
import { onCampus } from "../../utils/clock";
import { dayKey, fromKey } from "../../utils/days";
import { pathOf } from "../../utils/open";
import { helpName } from "../calendar/names";
import { shortName } from "../../utils/api/organizations";
import { CourseNumber } from "../host/HostMark";
import OpenLink from "../OpenLink";
import { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import { LoadError, Skeleton } from "../ui/States";
import CanceledView from "./CanceledView";
import Details from "./Details";
import Host from "./Host";
import { quietLink } from "../ui/links";
import { titleSize } from "./titleSize";
import Poster from "./Poster";
import PosterMark from "./PosterMark";
import { posterOf, timesOf } from "./times";
import { type EventData, useEvent } from "./useEvent";

const markOf = ({ session, page }: EventData) =>
  page?.host.kind !== "person" && (
    <PosterMark id={session.host_id} name={session.host} logo={session.logo} />
  );

/** Help is the number of its course, everything else its poster. */
function PanelHead({ event }: { event: EventData }) {
  const { session } = event;
  const number = shortName(session.host);
  if (session.kind === "help") {
    return (
      <>
        <h2 className="title pr-8">
          <CourseNumber
            id={session.host_id}
            number={number}
            size={40}
            className="block !leading-10 condensed"
          />
          {helpName([session])}
        </h2>
        <OpenLink to={{ kind: "course", number }} className={`${quietLink} mt-1.5`}>
          {session.host.slice(number.length + 1) || number}
        </OpenLink>
      </>
    );
  }
  const isLong = session.title.length > LONG;
  return (
    <div
      className={`grid items-end gap-4 pt-[3px] ${isLong ? "grid-cols-[112px_minmax(0,1fr)]" : "grid-cols-[150px_minmax(0,1fr)]"}`}
    >
      <Poster event={posterOf(session)} mark={markOf(event)} />
      {/* Clear of the button that closes the panel. */}
      <div className="pt-8">
        <h2 className={`title break-words ${titleSize(session.title)}`}>
          <bdi>{session.title}</bdi>
        </h2>
        <Host event={event} size="panel" />
      </div>
    </div>
  );
}

/** Letters in a title that needs more room beside its poster. */
const LONG = 28;

/** The way back to all of them. */
const Back = ({ className }: { className: string }) => (
  <span className={`flex items-center ${className}`}>
    <Link href="/events" className={buttonClass({ variant: "quiet", size: "sm" })}>
      <Icon name="left" />
      Events
    </Link>
  </span>
);

function PageView({ event, children }: { event: EventData; children: ReactNode }) {
  const { session } = event;
  const [day, hours] = timesOf(session);
  const isMobile = useIsMobile();
  // Others have a header with it.
  const { isSignedIn } = useAuth();
  return (
    <article className="h-full md:grid md:grid-cols-[minmax(0,46%)_minmax(0,1fr)]">
      <Poster
        event={posterOf(session)}
        mark={markOf(event)}
        tall
        above={isMobile && isSignedIn && <Back className="h-12 px-1.5 [&>a]:!text-current" />}
      />
      <div className="relative no-scrollbar px-11 pb-[50px] max-md:px-[18px] max-md:pb-10 md:overflow-y-auto">
        {!isMobile && isSignedIn ? (
          <Back className="-ml-3 mb-[30px] h-[60px]" />
        ) : (
          <div className="h-[90px] max-md:h-5" />
        )}
        <div className="max-w-[460px]">
          {children}
          <Host event={event} size="page" />
          <h1 className="text-40 font-bold leading-[42px] tracking-tighter narrow [text-wrap:balance] max-xl:text-28 max-xl:leading-8">
            {/* It is on a poster of ours, which is hidden from screen readers. */}
            {session.picture ? (
              <bdi>{session.title}</bdi>
            ) : (
              <>
                <span className="sr-only">{session.title}, </span>
                {day}
                <span className="sr-only">, </span>
                <br />
                {hours}
              </>
            )}
          </h1>
          <Details event={event} size="page" />
        </div>
      </div>
    </article>
  );
}

function Loading({ size }: { size: Props["size"] }) {
  if (size === "page") {
    return (
      <div
        aria-busy
        className="h-full md:grid md:grid-cols-[minmax(0,46%)_minmax(0,1fr)] md:gap-11"
      >
        <div className="aspect-[4/5] bg-fill md:aspect-auto" />
        <div className="space-y-4 max-md:p-[18px] md:pt-[90px]">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-20 w-72" />
        </div>
      </div>
    );
  }
  return (
    <div aria-busy className="flex items-end gap-4 pt-0.5">
      <Skeleton className="aspect-[4/5] w-[150px]" />
      <Skeleton className="h-12 w-32" />
    </div>
  );
}

type Props = {
  id: number;
  /** YYYY-MM-DD, the next date when left out. */
  day?: string;
  /** From its link, when only people with the link can see it. */
  linkKey?: string;
  size: "panel" | "page";
};

/** One date of an event, beside the calendar or on its own page. */
export default function EventView({ id, day, linkKey, size }: Props) {
  const router = useRouter();
  const { replace } = useOpen();
  const { isSignedIn } = useAuth();
  const { event, classOf, canceled, host, error, retry } = useEvent(id, day, linkKey);
  const isPage = size === "page";

  // A class is on the page of its course.
  useEffect(() => {
    if (!classOf) return;
    const course = { kind: "course", number: classOf } as const;
    if (isPage) router.replace(pathOf(course)!);
    else replace(day ? { ...course, event: id, day } : course);
  }, [classOf, isPage, id, day, router, replace]);

  const inset = isPage ? "px-11 pt-7 max-md:px-[18px]" : "";
  if (canceled) {
    const back = isSignedIn && <Back className="-ml-3 h-9" />;
    return <CanceledView canceled={canceled} host={host} size={size} back={back} />;
  }
  if (classOf || (!event && !error)) return <Loading size={size} />;
  if (isPage && error === "missing") notFound();
  if (!event) {
    return (
      <div className={inset}>
        {isPage && isSignedIn && <Back className="-ml-3 mb-4" />}
        {error === "missing" ? (
          <p className="pr-8 text-muted">Event not found</p>
        ) : (
          <LoadError onRetry={retry}>Couldn't load this event.</LoadError>
        )}
      </div>
    );
  }

  const { session, page } = event;
  // Beside its time it says when it was moved. Of a series nobody knows whether another day is meant.
  const from = page?.date.moved_from;
  const isSaid = !!from && dayKey(onCampus(from)) === day;
  const isAnotherDay = day !== undefined && session.day !== day && !isSaid;
  const notes = (isAnotherDay || error) && (
    <div className="mb-4 pr-8">
      {isAnotherDay && (
        <p className="text-muted">{`This event ${session.repeats ? "isn't on" : "was moved from"} ${formatLongDay(fromKey(day))}.`}</p>
      )}
      {error && <LoadError onRetry={retry}>Couldn't load some details.</LoadError>}
    </div>
  );
  if (isPage) return <PageView event={event}>{notes}</PageView>;
  return (
    <>
      {notes}
      <PanelHead event={event} />
      <Details event={event} size="panel" />
    </>
  );
}
