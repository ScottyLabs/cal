import { useState } from "react";
import { useRouter } from "next/navigation";
import { Menu, MenuButton } from "@headlessui/react";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useGoogle } from "~/context/GoogleContext";
import { useDraft } from "~/context/DraftContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { eventFile, removeHost } from "../../utils/api/events";
import { linkIdOf, openOf, pathOf, toParam } from "../../utils/open";
import { shortName } from "../../utils/api/organizations";
import { isOver, startOf } from "../../utils/session";
import FeedbackModal, { pageOfDate } from "../FeedbackModal";
import FormModal from "../FormModal";
import { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import { MenuDivider, MenuItem, MenuItems } from "../ui/Menu";
import CancelEvent from "./CancelEvent";
import type { EventData } from "./useEvent";
import { useShare } from "./useShare";

const peopleOf = (host: string) =>
  shortName(host) === host ? host : `the staff of ${shortName(host)}`;

type Props = {
  event: EventData;
  size: "panel" | "page";
  /** Whether the main button does that already. */
  isCopyMain: boolean;
  /** Where the row has no room for its button. */
  withEdit: boolean;
};

/** What else can be done with an event, at the end of its row. */
export default function EventMenu({ event, size, isCopyMain, withEdit }: Props) {
  const { session, page, isHosting, isOwn } = event;
  const { isSignedIn } = useAuth();
  const { isConnected } = useGoogle();
  const { go, goTo, refresh } = useCalendar();
  const { edit, copy } = useDraft();
  const { label, share } = useShare(session);
  const isMobile = useIsMobile();
  const router = useRouter();
  const [dialog, setDialog] = useState<"report" | "leave" | "cancel">();
  const isHelp = session.kind === "help";
  const isPage = size === "page";
  const canEdit = !!page?.can_edit;
  const canPrint = !!page?.is_listed && (canEdit || !isHelp);
  const print = `/events/${linkIdOf({ id: session.event_id, key: session.key })}/print?day=${session.day}`;
  // One that nobody goes to, or that is over, is only deleted. Others can go to the later dates of one that repeats.
  const isCanceling = !isOver(session) && (!!page?.tells?.date || !!session.repeats);

  const showOnCalendar = () => {
    // On a phone it would cover the calendar, which then shows its day.
    if (isMobile) goTo(startOf(session));
    router.push(isMobile ? "/" : `/?open=${toParam(openOf(session))}`);
  };

  // Those who run a club choose which of its events are in their own week.
  const canChoose = isHosting && !!page && !isOwn && !isOver(session);
  const { going, every, repeats } = session;
  const canKeep = !!page && !isConnected && !isOver(session);
  const canReport = isSignedIn && !!page && !isHosting;
  if (isPage && !isSignedIn && isCopyMain && !canPrint) return null;
  return (
    <>
      <Menu>
        <MenuButton
          aria-label="More options"
          className={buttonClass({ variant: "outline", size: "lg" })}
        >
          <Icon name="more" />
        </MenuButton>
        <MenuItems>
          {!isPage && !isHelp && (
            <MenuItem href={pathOf(openOf(session))!}>View event page</MenuItem>
          )}
          {isPage && isSignedIn && <MenuItem onClick={showOnCalendar}>Show on calendar</MenuItem>}
          {canChoose && (
            <MenuItem
              onClick={() => void go({ session, going: !going, every: going ? every : !!repeats })}
            >
              {going ? "Remove from your calendar" : "Add to your calendar"}
            </MenuItem>
          )}
          {!isCopyMain && <MenuItem onClick={share}>{label}</MenuItem>}
          {/* Who is signed out has a button for Google, and with a connection it is there already. */}
          {canKeep && isSignedIn && page.google_url && (
            <MenuItem href={page.google_url} isNewTab>
              Add to Google Calendar
            </MenuItem>
          )}
          {canKeep && <MenuItem href={eventFile(session)}>Download for another calendar</MenuItem>}
          {canPrint && (
            <MenuItem href={print} isNewTab>
              Print poster
            </MenuItem>
          )}
          {withEdit && (
            <MenuItem onClick={() => void edit(session.event_id, session.day)}>Edit</MenuItem>
          )}
          {canEdit && <MenuItem onClick={() => void copy(session.event_id)}>Duplicate</MenuItem>}
          {canReport && <MenuItem onClick={() => setDialog("report")}>Report a problem</MenuItem>}
          {canEdit && (
            <>
              <MenuDivider />
              {page.is_cohost && (
                <MenuItem onClick={() => setDialog("leave")}>Stop co-hosting</MenuItem>
              )}
              <MenuItem danger onClick={() => setDialog("cancel")}>
                {isCanceling ? "Cancel event" : "Delete event"}
              </MenuItem>
            </>
          )}
        </MenuItems>
      </Menu>
      {dialog === "report" && (
        <FeedbackModal
          about={{
            what: "event",
            page: pageOfDate(session),
            event: { ...session, hosts: page?.managed_by.map(peopleOf).join(" and ") },
          }}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog === "leave" && (
        <FormModal
          title={`Stop co-hosting ${session.title}?`}
          submit="Stop co-hosting"
          danger
          onFail={() => "Couldn't save your change. Try again."}
          onClose={() => setDialog(undefined)}
          onSubmit={async () => {
            await removeHost(session.event_id);
            refresh();
          }}
        >
          <p>
            {page?.cohost?.kind === "person"
              ? "You"
              : `The event will be removed from the ${page?.cohost?.name} page, and its admins`}{" "}
            won't be able to edit it. {page?.host.name} will see this in CMU Cal.
          </p>
        </FormModal>
      )}
      {dialog === "cancel" && (
        <CancelEvent session={session} size={size} onClose={() => setDialog(undefined)} />
      )}
    </>
  );
}
