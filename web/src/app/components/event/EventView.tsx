"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useOpen } from "../../hooks/useOpen";
import { formatLongDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { pathOf, toParam } from "../../utils/open";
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

const markOf = ({ session, page, isHosting }: EventData) =>
  !isHosting &&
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
        <h2 className="pr-8 text-[22px] font-bold leading-6 tracking-[-0.02em] [font-stretch:88%]">
          <CourseNumber
            id={session.host_id}
            number={number}
            size={40}
            className="block !leading-10 [font-stretch:76%]"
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
        <h2 className="break-words text-[22px] font-bold leading-6 tracking-[-0.02em] [font-stretch:88%] [text-wrap:balance]">
          {session.title}
        </h2>
        <Host event={event} size="panel" />
      </div>
    </div>
  );
}

function PageBar({ event: { session, isHosting } }: { event: EventData }) {
  const { isSignedIn } = useAuth();
  const { label, share } = useShare(session);
  const open = toParam({ kind: "event", id: session.event_id, day: session.day });
  return (
    <div className="-ml-3 -mr-7 mb-[30px] flex h-[60px] items-center max-md:-mr-2 max-md:mb-3 max-md:mt-1 max-md:h-14">
      {isSignedIn && (
        <Link
          href={`/?open=${open}`}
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
      <div className="no-scrollbar px-11 pb-[50px] max-md:px-[18px] max-md:pb-10 md:overflow-y-auto">
        <PageBar event={event} />
        <div className="max-w-[460px]">
          <Host event={event} size="page" />
          <h1 className="text-[40px] font-[750] leading-[42px] tracking-[-0.03em] [font-stretch:86%] [text-wrap:balance] max-md:text-[29px] max-md:leading-8">
            {/* It is on the poster, which is hidden from screen readers. */}
            <span className="sr-only">{session.title}, </span>
            {day}
            <span className="sr-only">, </span>
            <br />
            {hours}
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
  size: "panel" | "page";
};

/** One date of an event, beside the calendar or on its own page. */
export default function EventView({ id, day, size }: Props) {
  const router = useRouter();
  const { replace } = useOpen();
  const { event, classOf, error, retry } = useEvent(id, day);
  const isPage = size === "page";

  // A class is on the page of its course.
  useEffect(() => {
    if (!classOf) return;
    const course = { kind: "course", number: classOf } as const;
    if (isPage) router.replace(pathOf(course)!);
    else replace(day ? { ...course, event: id, day } : course);
  }, [classOf, isPage, id, day, router, replace]);

  if (classOf || (!event && !error)) return <Loading size={size} />;
  const inset = isPage ? "px-11 pt-7 max-md:px-[18px]" : "";
  if (!event) {
    return (
      <div className={inset}>
        {error === "missing" ? (
          <p className="pr-8 text-muted">This event is gone. Its host may have removed it.</p>
        ) : (
          <LoadError onRetry={retry}>Could not load this event.</LoadError>
        )}
      </div>
    );
  }

  const isMoved = day !== undefined && event.session.day !== day;
  return (
    <>
      {(isMoved || error) && (
        <div className={`${inset} mb-4 pr-8`}>
          {isMoved && <p className="text-muted">No longer on {formatLongDay(fromKey(day))}</p>}
          {error && <LoadError onRetry={retry}>Could not load all of it.</LoadError>}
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
