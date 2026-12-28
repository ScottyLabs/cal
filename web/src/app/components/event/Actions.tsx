import { useState } from "react";
import Link from "next/link";
import { useDraft } from "~/context/DraftContext";
import { useNow } from "../../hooks/useNow";
import { acceptHosting, removeHost } from "../../utils/api/events";
import { formatLongDay } from "../../utils/calendarUtils";
import { campusNow } from "../../utils/clock";
import { dayKey, fromKey } from "../../utils/days";
import { doorPath, openHost, pathOf } from "../../utils/open";
import { endOf } from "../../utils/session";
import type { EventPage } from "../../utils/types";
import Button, { buttonClass } from "../ui/Button";
import { quietLink } from "../ui/links";
import { LoadError, Skeleton } from "../ui/States";
import YesOrNo from "../YesOrNo";
import Answer, { MAIN } from "./Answer";
import Arrived from "./Arrived";
import { isDoorOpen } from "./checkIn";
import EventMenu from "./EventMenu";
import type { EventData } from "./useEvent";
import { useScan } from "./useScan";
import { useShare, useShareLink } from "./useShare";

type Asked = { page: EventPage; asked: NonNullable<EventPage["asked"]> };

/** What it means to say yes. */
function Invite({ page: { host, guest_list }, asked }: Asked) {
  const haveBothPages = host.kind !== "person" && asked.kind !== "person";
  return (
    <p className="mt-5 text-muted">
      <b className="font-semibold text-ink">
        {host.name} invited {asked.kind === "person" ? "you" : asked.name} to co-host.
      </b>{" "}
      If you accept, {haveBothPages && "the event will appear on both pages, and "}you can edit it
      {guest_list && " and see who signed up"}.
    </p>
  );
}

/** Nobody can answer until someone runs it, so the host tells them. */
function Unmanaged({ asked }: Pick<Asked, "asked">) {
  const { label, share } = useShareLink(asked.name, pathOf(openHost({ ...asked, id: asked.id! }))!);
  return (
    <div className="mt-4 text-muted">
      <p>
        Nobody manages {asked.name} on CMU Cal yet. Once someone does, they can accept your invite.
      </p>
      <button type="button" className={`${quietLink} mt-1 !text-ink`} onClick={share}>
        {label === "Share" ? "Share their page" : "Copy link to their page"}
      </button>
    </div>
  );
}

/** What to say to someone who scanned the code at the door and is not checked in. */
function NotHere({
  result,
  day,
  retry,
  isWaiting,
}: Pick<ReturnType<typeof useScan>, "result" | "day" | "retry"> & { isWaiting: boolean }) {
  if (result === "failed") {
    return (
      <div className="mt-2">
        <LoadError onRetry={retry}>Couldn't check you in.</LoadError>
      </div>
    );
  }
  let text;
  if (result === "expired") text = "This code has expired. Scan it again.";
  if (result === "full") {
    text = isWaiting
      ? "This event is full, but a host can still let you in."
      : "This event is full. Join the waitlist, and a host can still let you in.";
  }
  if (result === "closed") {
    const isToday = day === dayKey(campusNow());
    text = isToday
      ? "Check-in is closed."
      : `This code was for ${formatLongDay(fromKey(day))}, not for today.`;
  }
  return (
    text && (
      <p role="alert" className="mt-4 text-14 font-semibold">
        {text}
      </p>
    )
  );
}

/** The one row of things to do with an event: the main one, Edit for who can, and the rest in a menu. For who holds it the main one is to share it, and to check people in while they arrive. An invite to co-host is answered first. */
export default function Actions({ event, size }: { event: EventData; size: "panel" | "page" }) {
  const { session, page, isHosting } = event;
  const { edit } = useDraft();
  const { label, share } = useShare(session);
  const scan = useScan(event);
  const now = useNow();
  const [isSeen, setIsSeen] = useState(false);
  const isOver = endOf(session) < now;
  const asked = page?.asked;
  const isInvited = !!asked?.can_answer;
  const isForSharing = isHosting || (isOver && !scan.door && !scan.isHere);
  const isAtDoor = isHosting && !!page?.guest_list && isDoorOpen(session, now);
  const canEdit = isHosting || !!page?.can_edit;
  // "Go every week" takes its room. Only site admins see both.
  const withEdit = canEdit && (isForSharing || isInvited || !session.repeats);

  const rest = (
    <>
      {withEdit && (
        <Button
          variant="outline"
          size="lg"
          onClick={() => void edit(session.event_id, session.day)}
        >
          Edit
        </Button>
      )}
      <EventMenu
        event={event}
        size={size}
        isCopyMain={isForSharing && !isInvited && !isAtDoor}
        withEdit={canEdit && !withEdit}
      />
    </>
  );

  if (page && asked?.can_answer) {
    return (
      <section aria-label="Co-host invite">
        <Invite page={page} asked={asked} />
        <div className="mt-3.5 flex gap-2">
          <YesOrNo
            isMain
            yes="Accept"
            about={`co-hosting ${page.title}`}
            onAnswer={(isYes) => (isYes ? acceptHosting : removeHost)(page.id)}
          />
          {rest}
        </div>
      </section>
    );
  }
  if (scan.isAsking) {
    return <Skeleton className="arrives mt-[18px] h-[42px] max-md:h-12" />;
  }
  return (
    <>
      {scan.arrivedAt && !isSeen && (
        <Arrived session={session} at={scan.arrivedAt} onClose={() => setIsSeen(true)} />
      )}
      <NotHere {...scan} isWaiting={!!session.waiting} />
      {asked?.is_managed && <p className="mt-4 text-muted">Waiting for {asked.name} to accept</p>}
      {asked && !asked.is_managed && <Unmanaged asked={asked} />}
      {isForSharing ? (
        <div className="mt-[18px] flex gap-2">
          {isAtDoor ? (
            <Link
              href={doorPath({ id: session.event_id, key: session.key }, session.day)}
              className={`${buttonClass({ variant: isOver ? "outline" : "primary", size: "lg" })} ${MAIN}`}
            >
              Check-in
            </Link>
          ) : (
            <Button
              variant={isOver ? "outline" : "primary"}
              size="lg"
              className={MAIN}
              onClick={share}
            >
              {label}
            </Button>
          )}
          {rest}
        </div>
      ) : (
        <Answer event={event} door={scan.door} isHere={scan.isHere}>
          {rest}
        </Answer>
      )}
    </>
  );
}
