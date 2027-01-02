import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useUpdates } from "~/context/UpdatesContext";
import { decideClaim } from "../../utils/api/claims";
import { acceptHosting, removeHost } from "../../utils/api/events";
import type { Change, Update } from "../../utils/api/updates";
import { formatStart } from "../../utils/calendarUtils";
import { managePath, openHost } from "../../utils/open";
import { placeOf } from "../../utils/places";
import { hasHours, onSameDay, startOf } from "../../utils/session";
import { momentOf } from "../event/times";
import { ClubLogo, CourseNumber } from "../host/HostMark";
import { quietLink } from "../ui/links";
import More from "../ui/More";
import Part from "../ui/Part";
import Row from "../ui/Row";
import YesOrNo from "../YesOrNo";
import { DateMark } from "./DayNumber";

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

/** To an invite to co-host. */
const ANSWERS = {
  yes: "is now a co-host",
  no: "declined to co-host",
  left: "is no longer a co-host",
};

/** What changed, in a line. */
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
          <Strong>You're in.</Strong> A spot opened up.
        </span>
      );
    case "waiting":
      return (
        <span className="block">
          <Strong>You're on the waitlist.</Strong>{" "}
          {change.held ? "You no longer manage this event." : "The number of spots was reduced."}
        </span>
      );
    case "removed":
      return <span className="block">The hosts removed you from the guest list</span>;
    case "gone":
      return (
        <span className="block">
          No longer {change.site ? `on ${change.site}` : "in your linked calendar"}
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
        <span className="block">
          {change.by} is now a co-host, and can see your name
          {change.has_questions ? ", email and answers" : " and email"}
        </span>
      );
    case "answered":
      return (
        <span className="block">
          {change.by} {ANSWERS[change.answer]}
        </span>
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
    case "added":
      return (
        <span className="block">
          {change.role === "admin"
            ? `${change.by} made you an admin of this ${what}`
            : `${change.by} added you. You can now host for this ${what}`}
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
    case "feedback":
      return (
        <>
          {change.unsafe > 0 && (
            <span className="block">
              <Strong>
                {change.unsafe} report{change.unsafe > 1 && "s"} of something inappropriate or
                unsafe
              </Strong>
            </span>
          )}
          {change.other > 0 && (
            <span className="block">
              {change.other} {change.unsafe > 0 && "more "}waiting
            </span>
          )}
        </>
      );
    case "problem":
      return <span className="block">Someone reported a problem</span>;
  }
}

/** Longer messages start with so many letters. */
const LONG = 160;

/** Its two answers, for a request. */
function Answer({ change, update: { date, title } }: { change: Change; update: Update }) {
  if (change.kind === "claim") {
    return (
      <YesOrNo
        yes="Approve"
        about={`${change.by} for ${title}`}
        onAnswer={(isYes) => decideClaim(change.claim_id, isYes)}
      />
    );
  }
  if (change.kind !== "host") return null;
  return (
    <YesOrNo
      yes="Accept"
      about={title}
      onAnswer={(isYes) => (isYes ? acceptHosting : removeHost)(date!.event_id)}
    />
  );
}

/** The event on its date, or what the request is about. */
function leadsTo({ date, host, changes }: Update) {
  if (date) return { kind: "event", id: date.event_id, day: date.day, key: date.key } as const;
  if (changes.some(({ kind }) => kind === "feedback")) return "/manager";
  if (!host) return undefined;
  const isTheirs = changes.some(
    (change) =>
      change.kind === "claim" ||
      change.kind === "added" ||
      (change.kind === "decided" && change.approved),
  );
  return isTheirs ? managePath(host) : openHost(host);
}

function UpdateRow({ update, above }: { update: Update; above?: Update }) {
  const { title, host, date, changes } = update;
  const [isAll, setIsAll] = useState(false);
  const start = date && startOf(onSameDay(date));
  const isCanceled = changes.some(({ kind }) => kind === "canceled");
  const isCourse = host?.kind === "course";
  const isCut = !isAll && changes.some(({ quote = "" }) => quote.length > LONG);
  const shortened = (quote: string) =>
    isAll || quote.length <= LONG ? quote : `${quote.slice(0, LONG).trimEnd()}...`;
  let when: ReactNode = "";
  if (start) {
    when = (
      <DateMark date={start} above={above?.date ? startOf(onSameDay(above.date)) : undefined} />
    );
  }
  return (
    <Row
      data-update
      when={when}
      mark={
        host && !isCourse && <ClubLogo id={host.id} name={host.name} logo={host.logo} size={30} />
      }
      title={
        <>
          {isCourse && (
            <CourseNumber
              id={host.id}
              number={host.course_number ?? host.name}
              size={16}
              className="block"
            />
          )}
          {isCanceled ? <s>{title}</s> : title}
        </>
      }
      to={leadsTo(update)}
      below={
        (isCut || isAsked(update)) && (
          <>
            {isCut && (
              <button type="button" className={quietLink} onClick={() => setIsAll(true)}>
                Show all
              </button>
            )}
            {changes.map((change, i) => (
              <Answer key={`${change.kind}/${i}`} change={change} update={update} />
            ))}
          </>
        )
      }
    >
      {changes.map((change, i) => (
        // Two messages have nothing else that tells them apart.
        <Fragment key={`${change.kind}/${i}`}>
          <Said change={change} update={update} />
          {change.quote && (
            <span className="block whitespace-pre-line">"{shortened(change.quote)}"</span>
          )}
        </Fragment>
      ))}
    </Row>
  );
}

/** What tells two requests for the same club apart. */
const claimOf = ({ changes }: Update) =>
  changes.map((change) => change.kind === "claim" && change.claim_id).join();

const MOMENT = 1000;

/** Whether someone can see the middle of it, which nothing else covers. */
function isOnScreen(row: Element) {
  const { left, top, width, height } = row.getBoundingClientRect();
  return row.contains(document.elementFromPoint(left + width / 2, top + height / 2));
}

const isAsked = ({ changes }: Update) =>
  changes.some(({ kind }) => kind === "host" || kind === "claim");

const isUrgent = (update: Update) =>
  isAsked(update) ||
  update.changes.some((change) => change.kind === "feedback" && change.unsafe > 0);

const moveOf = ({ changes }: Update) =>
  changes.length === 1 && changes[0]!.kind === "moved" ? changes[0] : undefined;

/** A series that its source lists as single events moves as one. */
function joined(updates: Update[]) {
  const all: Update[] = [];
  for (const update of updates) {
    const change = moveOf(update);
    const at = all.findIndex(
      (other) =>
        change &&
        moveOf(other) &&
        other.title === update.title &&
        other.host?.id === update.host?.id,
    );
    if (at < 0) all.push(update);
    else {
      const first = all[at]!;
      const changes = [{ ...moveOf(first)!, later: true }];
      all[at] = { ...first, ids: [...first.ids, ...update.ids], changes };
    }
  }
  return all;
}

const NONE: Update[] = [];
/** More would push the day out of sight. */
const MOST = 3;

/** What changed for the person, above the day. What waits for an answer comes first. Nothing at all when nothing did. */
export default function Updates() {
  const { updates: each = NONE, see } = useUpdates();
  const updates = useMemo(() => joined(each), [each]);
  const [isAll, setIsAll] = useState(false);
  const shown = useMemo(() => {
    const inOrder = [...updates.filter(isUrgent), ...updates.filter((update) => !isUrgent(update))];
    return isAll ? inOrder : inOrder.slice(0, MOST);
  }, [updates, isAll]);
  const list = useRef<HTMLUListElement>(null);

  // What was there at two looks in a row was there for a moment.
  useEffect(() => {
    if (shown.length === 0) return;
    let last: Element[] = [];
    const timer = setInterval(() => {
      const rows = [...(list.current?.querySelectorAll("[data-update]") ?? [])];
      const there = document.visibilityState === "visible" ? rows.filter(isOnScreen) : [];
      see(
        there.filter((row) => last.includes(row)).flatMap((row) => shown[rows.indexOf(row)]!.ids),
      );
      last = there;
    }, MOMENT);
    return () => clearInterval(timer);
  }, [shown, see]);

  if (updates.length === 0) return null;
  return (
    <div className="mb-6 border-b border-line pb-4">
      <Part title="Updates">
        <ul ref={list} className="space-y-[3px]">
          {shown.map((update, i) => (
            <UpdateRow
              key={
                update.date
                  ? `${update.date.event_id}/${update.date.start}`
                  : `${update.title}/${update.ids[0] ?? claimOf(update)}`
              }
              update={update}
              above={shown[i - 1]}
            />
          ))}
        </ul>
        <div className="ml-[60px]">
          <More count={updates.length - shown.length} onClick={() => setIsAll(true)} />
        </div>
      </Part>
    </div>
  );
}
