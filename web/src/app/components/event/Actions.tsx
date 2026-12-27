import { useDraft } from "~/context/DraftContext";
import { acceptHosting, removeHost } from "../../utils/api/events";
import { campusNow } from "../../utils/clock";
import { openHost, pathOf } from "../../utils/open";
import { endOf } from "../../utils/session";
import type { EventPage } from "../../utils/types";
import Button from "../ui/Button";
import { quietLink } from "../ui/links";
import YesOrNo from "../YesOrNo";
import Answer, { MAIN } from "./Answer";
import EventMenu from "./EventMenu";
import type { EventData } from "./useEvent";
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

/** The one row of things to do with an event: the main one, Edit for who can, and the rest in a menu. An invite to co-host is answered first. */
export default function Actions({ event, size }: { event: EventData; size: "panel" | "page" }) {
  const { session, page, isHosting } = event;
  const { edit } = useDraft();
  const { label, share } = useShare(session);
  const isOver = endOf(session) < campusNow();
  const asked = page?.asked;
  const isInvited = !!asked?.can_answer;
  const isForSharing = isHosting || isOver;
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
        isCopyMain={isForSharing && !isInvited}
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
  return (
    <>
      {asked?.is_managed && <p className="mt-4 text-muted">Waiting for {asked.name} to accept</p>}
      {asked && !asked.is_managed && <Unmanaged asked={asked} />}
      {isForSharing ? (
        <div className="mt-[18px] flex gap-2">
          <Button
            variant={isOver ? "outline" : "primary"}
            size="lg"
            className={MAIN}
            onClick={share}
          >
            {label}
          </Button>
          {rest}
        </div>
      ) : (
        <Answer event={event}>{rest}</Answer>
      )}
    </>
  );
}
