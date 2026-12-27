import { type ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useCalendar } from "~/context/CalendarContext";
import { useToast } from "~/context/ToastContext";
import { useUpdates } from "~/context/UpdatesContext";
import { decideClaim, refusal } from "../../utils/api/claims";
import { acceptHosting, removeHost } from "../../utils/api/events";
import type { Change, Update } from "../../utils/api/updates";
import { formatDay, formatStart } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";
import { managePath, openHost } from "../../utils/open";
import { placeOf } from "../../utils/places";
import { hasHours, onSameDay, startOf } from "../../utils/session";
import { momentOf } from "../event/times";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import OpenLink from "../OpenLink";
import Button from "../ui/Button";
import { ROWS } from "./DayList";
import { weekday } from "./DayNumber";

const Strong = ({ children }: { children: ReactNode }) => (
  <b className="font-semibold text-ink">{children}</b>
);

/** The old time crossed out and the new one, and the same for a place. */
function Moved({ change, date }: { change: Change & { kind: "moved" }; date: Update["date"] }) {
  if (!date) return null;
  const now = onSameDay(date);
  const was = startOf(onSameDay({ ...date, start: change.was }));
  const start = startOf(now);
  const steps: [string, string][] = [];
  if (was.getTime() !== start.getTime()) {
    const withTime = hasHours(now);
    steps.push([momentOf(was, start, withTime), momentOf(start, was, withTime)]);
  }
  const [before, after] = [placeOf(change.was_place), placeOf(date.location)];
  if (before.text !== after.text) {
    steps.push([before.kind === "unknown" ? "" : before.text, after.text]);
  }
  return (
    <>
      {steps.map(([before, after], i) => (
        <span key={after} className="block">
          {i === 0 && <b className="font-semibold text-now">Moved </b>}
          {before && (
            <>
              <s className="text-faint">{before}</s>{" "}
            </>
          )}
          <Strong>{after}</Strong>
        </span>
      ))}
      {change.later && <span className="block">Later dates also moved</span>}
    </>
  );
}

/** What changed, in a line. What someone wrote comes after it. */
function Said({ change, update: { host, date } }: { change: Change; update: Update }) {
  const what = host?.kind === "course" ? "course" : host?.kind === "group" ? "page" : "club";
  switch (change.kind) {
    case "moved":
      return <Moved change={change} date={date} />;
    case "canceled":
      return (
        <>
          <b className="block font-semibold text-now">Canceled</b>
          {change.more > 0 && (
            <span className="block">
              {change.more} more {change.events ? "event" : "date"}
              {change.more > 1 && "s"} also canceled
            </span>
          )}
        </>
      );
    case "in":
      return (
        <span className="block">
          <Strong>You're in.</Strong> A spot opened up
        </span>
      );
    case "waiting":
      return (
        <span className="block">
          <Strong>You're on the waitlist.</Strong> The number of spots was reduced
        </span>
      );
    case "time":
      return (
        <span className="block">
          {change.by} chose <Strong>{date && formatStart(startOf(date))}</Strong>
        </span>
      );
    case "cohost":
      return (
        <span className="block">{change.by} is now a co-host, and can see your name and email</span>
      );
    case "host":
      return (
        <span className="block">
          {host?.name} invited {change.asked ?? "you"} to co-host
        </span>
      );
    case "claim":
      return (
        <span className="block">
          {change.by} ({change.andrew_id}) asked to manage this {what}
        </span>
      );
    case "decided":
      return (
        <span className="block">
          {change.approved
            ? `You can now manage this ${what}`
            : `Your request to ${host ? "manage" : "add"} this ${what} was declined`}
        </span>
      );
    case "message":
      return <span className="block">From {change.by}</span>;
  }
}

/** Longer messages start with so many letters. */
const LONG = 160;

function Buttons({ change, update }: { change: Change; update: Update }) {
  const { refresh } = useCalendar();
  const toast = useToast();
  const [isBusy, setIsBusy] = useState(false);
  if (change.kind !== "host" && change.kind !== "claim") return null;

  const answer = async (isYes: boolean) => {
    setIsBusy(true);
    try {
      if (change.kind === "claim") await decideClaim(change.claim_id, isYes);
      else await (isYes ? acceptHosting : removeHost)(update.date!.event_id);
      // The buttons leave with the request.
    } catch (error) {
      console.error("Failed to answer a request", error);
      toast({ message: refusal(error, "Couldn't save your response. Try again.").error });
      setIsBusy(false);
    }
    refresh();
  };
  const yes = change.kind === "claim" ? "Approve" : "Accept";
  const about = change.kind === "claim" ? `${change.by} for ${update.title}` : update.title;
  return (
    <span className="mt-2 flex gap-1.5">
      <Button
        size="sm"
        variant="outline"
        aria-label={`${yes} ${about}`}
        disabled={isBusy}
        onClick={() => void answer(true)}
      >
        {yes}
      </Button>
      <Button
        size="sm"
        variant="quiet"
        aria-label={`Decline ${about}`}
        disabled={isBusy}
        onClick={() => void answer(false)}
      >
        Decline
      </Button>
    </span>
  );
}

type AboutProps = { update: Update; className: string; children: ReactNode };

/** Opens the event on its date, or what the request is about. */
function About({ update: { date, host, changes }, className, children }: AboutProps) {
  if (date) {
    const event = { kind: "event", id: date.event_id, day: date.day, key: date.key } as const;
    return (
      <OpenLink to={event} className={className}>
        {children}
      </OpenLink>
    );
  }
  if (!host) return <div className={className}>{children}</div>;
  const isTheirs = changes.some(
    (change) => change.kind === "claim" || (change.kind === "decided" && change.approved),
  );
  return isTheirs ? (
    <Link href={managePath(host)} className={className}>
      {children}
    </Link>
  ) : (
    <OpenLink to={openHost(host)} className={className}>
      {children}
    </OpenLink>
  );
}

/** As in the list of a day, with the date in place of the time. */
function Row({ update, isSameDay }: { update: Update; isSameDay: boolean }) {
  const { title, host, date, changes } = update;
  const [isAll, setIsAll] = useState(false);
  const start = date && startOf(onSameDay(date));
  const isThisMonth = start?.getMonth() === campusNow().getMonth();
  const isCanceled = changes.some(({ kind }) => kind === "canceled");
  const isCourse = host?.kind === "course";
  const quotes = changes.flatMap(({ quote }) => (quote ? [quote] : []));
  const isCut = !isAll && quotes.some((quote) => quote.length > LONG);
  return (
    <li className="contents">
      <span className="pt-[9px] leading-none">
        {start && (
          <span className={isSameDay ? "sr-only" : ""}>
            <span className="sr-only">{formatDay(start)}</span>
            <b aria-hidden className="num block text-20 leading-[18px]">
              {start.getDate()}
            </b>
            <span aria-hidden className="text-12 text-muted">
              {isThisMonth ? weekday(start) : start.toLocaleDateString("en-US", { month: "short" })}
            </span>
          </span>
        )}
      </span>
      <div data-update className="min-w-0 rounded py-2 pl-2.5 pr-1 hover:bg-fill">
        <About update={update} className="flex items-start gap-[11px] rounded">
          {host && !isCourse && (
            <ClubLogo id={host.id} name={host.name} logo={host.logo} size={30} />
          )}
          <span className="min-w-0 flex-1 break-words text-13 leading-4 text-muted max-md:text-14 max-md:leading-[17px]">
            {isCourse && (
              <CourseNumber
                id={host.id}
                number={host.course_number ?? host.name}
                size={16}
                className="block"
              />
            )}
            <span className="block text-14 font-semibold leading-[17px] text-ink max-md:text-15 max-md:leading-[18px]">
              {isCanceled ? <s>{title}</s> : title}
            </span>
            {changes.map((change, i) => (
              // Two messages have nothing else that tells them apart.
              <Said key={`${change.kind}/${i}`} change={change} update={update} />
            ))}
            {quotes.map((quote, i) => (
              <span key={`${i}/${quote}`} className="block whitespace-pre-line">
                "{isAll || quote.length <= LONG ? quote : `${quote.slice(0, LONG).trimEnd()}...`}"
              </span>
            ))}
          </span>
        </About>
        <div className={host && !isCourse ? "pl-[41px]" : ""}>
          {isCut && (
            <button
              type="button"
              className="tap mt-1 rounded text-13 font-medium underline-offset-[3px] hover:underline max-md:text-14"
              onClick={() => setIsAll(true)}
            >
              Show all
            </button>
          )}
          {changes.map((change) => (
            <Buttons key={change.kind} change={change} update={update} />
          ))}
        </div>
      </div>
    </li>
  );
}

/** Two beside each other. */
const ACROSS = "md:grid-cols-[50px_minmax(0,1fr)_50px_minmax(0,1fr)]";

/** What tells two requests for the same club apart. */
const claimOf = ({ changes }: Update) =>
  changes.map((change) => change.kind === "claim" && change.claim_id).join();

const MOMENT = 1000;

/** Whether someone can see the middle of it, which nothing else covers. */
function isOnScreen(row: Element) {
  const { left, top, width, height } = row.getBoundingClientRect();
  return row.contains(document.elementFromPoint(left + width / 2, top + height / 2));
}

/** What changed for the person, above the day, or above a week or month that has no day beside it (`isAcross`). Nothing at all when nothing did. */
export default function Updates({ isAcross = false }: { isAcross?: boolean }) {
  const { updates = [], see } = useUpdates();
  const list = useRef<HTMLUListElement>(null);

  // What was there at two looks in a row was there for a moment.
  useEffect(() => {
    if (updates.length === 0) return;
    let last: Element[] = [];
    const timer = setInterval(() => {
      const rows = [...(list.current?.querySelectorAll("[data-update]") ?? [])];
      const there = document.visibilityState === "visible" ? rows.filter(isOnScreen) : [];
      see(
        there.filter((row) => last.includes(row)).flatMap((row) => updates[rows.indexOf(row)]!.ids),
      );
      last = there;
    }, MOMENT);
    return () => clearInterval(timer);
  }, [updates, see]);

  if (updates.length === 0) return null;
  return (
    <div
      className={`border-b border-line ${isAcross ? "relative max-h-[35%] flex-shrink-0 overflow-y-auto px-[22px] pb-3 no-scrollbar max-md:px-[18px]" : "mb-6 pb-4"}`}
    >
      <h2 className="heading mb-1">Updates</h2>
      <ul ref={list} className={`${ROWS} ${isAcross ? ACROSS : ""}`}>
        {updates.map((update, i) => (
          <Row
            key={
              update.date
                ? `${update.date.event_id}/${update.date.start}`
                : `${update.title}/${update.ids[0] ?? claimOf(update)}`
            }
            update={update}
            isSameDay={!isAcross && !!update.date && updates[i - 1]?.date?.day === update.date.day}
          />
        ))}
      </ul>
    </div>
  );
}
