"use client";

import { useEffect } from "react";
import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { formatLongDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { openOf, pathOf, toParam } from "../../utils/open";
import { helpName } from "../calendar/names";
import { shortName } from "../../utils/api/organizations";
import { CourseNumber } from "../host/HostMark";
import OpenLink from "../OpenLink";
import Button, { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import { LoadError, Skeleton } from "../ui/States";
import Details from "./Details";
import Host, { LINK } from "./Host";
import Poster from "./Poster";
import PosterMark from "./PosterMark";
import { posterOf, timesOf } from "./times";
import { type EventData, useEvent } from "./useEvent";
import { useShare } from "./useShare";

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
        <OpenLink to={{ kind: "course", number }} className={`${LINK} mt-1.5`}>
          {session.host.slice(number.length + 1) || number}
        </OpenLink>
      </>
    );
  }
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] items-end gap-4 pt-0.5">
      <Poster event={posterOf(session)} mark={markOf(event)} withTitle={false} />
      {/* Clear of the button that closes the panel. */}
      <div className="pt-8">
        <h2
          className={`title break-words ${session.title.length > LONG ? "!text-20 !leading-6" : ""}`}
        >
          {session.title}
        </h2>
        <Host event={event} size="panel" />
      </div>
    </div>
  );
}

/** Letters in a title that would be taller than its poster. */
const LONG = 45;

function PageBar({ event: { session, isHosting } }: { event: EventData }) {
  const { isSignedIn } = useAuth();
  const { label, share } = useShare(session);
  const { goTo } = useCalendar();
  const isMobile = useIsMobile();
  const open = toParam(openOf(session));
  return (
    <div className="-ml-3 -mr-7 mb-[30px] flex h-[60px] items-center max-md:-mr-2 max-md:mb-3 max-md:mt-1 max-md:h-14">
      {isSignedIn && (
        <Link
          // On a phone it would cover the calendar, which then shows its day.
          href={isMobile ? "/" : `/?open=${open}`}
          onClick={() => isMobile && goTo(fromKey(session.day))}
          className={`${buttonClass({ variant: "quiet", size: "sm" })} !text-ink`}
        >
          <Icon name="left" />
          Calendar
        </Link>
      )}
      {!isHosting && (
        <Button variant="outline" size="sm" className="ml-auto" onClick={share}>
          {label}
        </Button>
      )}
    </div>
  );
}

function PageView({ event }: { event: EventData }) {
  const { session } = event;
  const [day, hours] = timesOf(session);
  return (
    <article className="h-full md:grid md:grid-cols-[minmax(0,46%)_minmax(0,1fr)]">
      <Poster event={posterOf(session)} mark={markOf(event)} tall />
      <div className="relative no-scrollbar px-11 pb-[50px] max-md:px-[18px] max-md:pb-10 md:overflow-y-auto">
        <PageBar event={event} />
        <div className="max-w-[460px]">
          <Host event={event} size="page" />
          <h1 className="text-40 font-bold leading-[42px] tracking-tighter narrow [text-wrap:balance] max-xl:text-28 max-xl:leading-8">
            {/* It is on a poster of ours, which is hidden from screen readers. */}
            {session.picture ? (
              session.title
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
      <Skeleton className="aspect-[4/5] w-28" />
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
  const { event, classOf, canceled, error, retry } = useEvent(id, day, linkKey);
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
    return (
      <div className={`${inset} pr-8`}>
        <h1 className="title">
          <s>{canceled.canceled}</s>
        </h1>
        <p className="mt-1 text-muted">{canceled.host}</p>
        <p className="mt-4 font-semibold text-now">
          This event was canceled. It was scheduled for {formatLongDay(fromKey(canceled.day))}.
        </p>
        {canceled.message && (
          <p className="mt-3 whitespace-pre-line break-words">"{canceled.message}"</p>
        )}
        {canceled.next && (
          <OpenLink
            to={{
              kind: "event",
              id: canceled.next.event_id,
              day: canceled.next.day,
              key: canceled.next.key,
            }}
            className="tap mt-4 inline-block rounded font-semibold underline underline-offset-2"
          >
            Next: {formatLongDay(fromKey(canceled.next.day))}
          </OpenLink>
        )}
      </div>
    );
  }
  if (classOf || (!event && !error)) return <Loading size={size} />;
  if (isPage && error === "missing") notFound();
  if (!event) {
    return (
      <div className={inset}>
        {error === "missing" ? (
          <p className="pr-8 text-muted">Event not found</p>
        ) : (
          <LoadError onRetry={retry}>Couldn't load this event.</LoadError>
        )}
      </div>
    );
  }

  const isMoved = day !== undefined && event.session.day !== day;
  return (
    <>
      {(isMoved || error) && (
        <div className={`${inset} mb-4 pr-8`}>
          {isMoved && (
            <p className="text-muted">This event was moved from {formatLongDay(fromKey(day))}.</p>
          )}
          {error && <LoadError onRetry={retry}>Couldn't load some details.</LoadError>}
        </div>
      )}
      {isPage ? (
        <PageView event={event} />
      ) : (
        <>
          <PanelHead event={event} />
          <Details event={event} size="panel" />
        </>
      )}
    </>
  );
}
