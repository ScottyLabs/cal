import { useState } from "react";
import { useRouter } from "next/navigation";
import { Menu, MenuButton } from "@headlessui/react";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { fromKey } from "../../utils/days";
import { linkIdOf, openOf, pathOf, toParam } from "../../utils/open";
import { shortName } from "../../utils/api/organizations";
import { titleOf } from "../../utils/session";
import FeedbackModal from "../FeedbackModal";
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
  const { session, page, isHosting } = event;
  const { isSignedIn } = useAuth();
  const { goTo } = useCalendar();
  const { edit, copy } = useDraft();
  const { label, share } = useShare(session);
  const isMobile = useIsMobile();
  const router = useRouter();
  const [dialog, setDialog] = useState<"report" | "cancel">();
  const isHelp = session.kind === "help";
  const isPage = size === "page";
  const canEdit = !!page?.can_edit;
  const canPrint = !!page?.is_listed && (canEdit || !isHelp);
  const print = `/events/${linkIdOf({ id: session.event_id, key: session.key })}/print?day=${session.day}`;
  // One that nobody goes to is only deleted. Others can go to the later dates of one that repeats.
  const others = (page?.going ?? 1) - Number(session.going) + (page?.waiting ?? 0);
  const isCanceling = others > 0 || !!session.repeats;

  const showOnCalendar = () => {
    // On a phone it would cover the calendar, which then shows its day.
    if (isMobile) goTo(fromKey(session.day));
    router.push(isMobile ? "/" : `/?open=${toParam(openOf(session))}`);
  };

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
          {!isCopyMain && <MenuItem onClick={share}>{label}</MenuItem>}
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
              <MenuItem danger onClick={() => setDialog("cancel")}>
                {isCanceling ? "Cancel event" : "Delete event"}
              </MenuItem>
            </>
          )}
        </MenuItems>
      </Menu>
      {dialog === "report" && (
        <FeedbackModal
          title="Report a problem"
          about={{
            ...session,
            title: titleOf(session),
            hosts: page?.managed_by.map(peopleOf).join(" and "),
          }}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog === "cancel" && (
        <CancelEvent session={session} size={size} onClose={() => setDialog(undefined)} />
      )}
    </>
  );
}
