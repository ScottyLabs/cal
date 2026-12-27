import { useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { useToast } from "~/context/ToastContext";
import { linkProblem } from "../../utils/api/api";
import { linkCalendar, unlinkCalendar } from "../../utils/api/linkedCalendars";
import type { CalendarSourceType } from "../../utils/types";
import { quietLink } from "../ui/links";
import FormModal from "../FormModal";
import Part from "../ui/Part";
import ModalEventLink from "../ModalEventLink";
import { buttonClass } from "../ui/Button";
import Icon from "../ui/Icon";
import { MenuItem, MenuItems } from "../ui/Menu";
import { Rows } from "../ui/Row";
import { failure } from "./failure";
import { linkName, linkStatus } from "./links";
import type { ManageProps } from "./ManagePanel";

/** The calendars whose events are copied here. */
export default function Calendars({ host, links, canEdit, onChange }: ManageProps) {
  const [isLinking, setIsLinking] = useState(false);
  const [removing, setRemoving] = useState<CalendarSourceType>();
  const toast = useToast();
  const isCourse = host.type === "COURSE";

  const sync = async ({ url, category_id }: CalendarSourceType) => {
    try {
      await linkCalendar(host.org_id, { url, category_id });
    } catch (error) {
      toast({
        message: linkProblem(error) ?? failure("Couldn't sync the calendar. Try again.")(error),
      });
    }
    onChange();
  };

  return (
    <Part
      title="Calendars"
      note={
        <button
          type="button"
          aria-label="Link calendar"
          className={quietLink}
          onClick={() => setIsLinking(true)}
        >
          Link
        </button>
      }
    >
      {links.length === 0 && (
        <p className="text-muted">
          {isCourse
            ? "Link the page that lists your office hours, or a calendar."
            : "Link a Google or Outlook calendar to add its events."}
        </p>
      )}
      <Rows>
        {links.map((link) => {
          const hasFailed = link.active && link.last_sync_status === "error";
          return (
            <li key={link.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{linkName(link.url)}</p>
                <p className={hasFailed ? "text-now" : "text-muted"}>{linkStatus(link)}</p>
              </div>
              {canEdit(link.category_id) && (
                <Menu>
                  <MenuButton
                    aria-label={`Options for ${linkName(link.url)}`}
                    className={`${buttonClass({ variant: "faint", size: "icon" })} -mr-2`}
                  >
                    <Icon name="more" />
                  </MenuButton>
                  <MenuItems>
                    <MenuItem onClick={() => void sync(link)}>
                      {link.active ? "Sync now" : "Turn on"}
                    </MenuItem>
                    <MenuItem danger onClick={() => setRemoving(link)}>
                      Remove
                    </MenuItem>
                  </MenuItems>
                </Menu>
              )}
            </li>
          );
        })}
      </Rows>

      {isLinking && (
        <ModalEventLink
          host={{ id: host.org_id, name: host.name }}
          isCourse={isCourse}
          onClose={() => {
            setIsLinking(false);
            onChange();
          }}
        />
      )}
      {removing && (
        <FormModal
          title="Remove this calendar?"
          submit="Remove"
          danger
          onFail={failure("Couldn't remove the calendar. Try again.")}
          onClose={() => setRemoving(undefined)}
          onSubmit={async () => {
            await unlinkCalendar(host.org_id, removing.id);
            onChange();
          }}
        >
          <p>
            {removing.event_count > 0 &&
              "Its events will be deleted from CMU Cal. Anyone going will see upcoming ones as canceled. "}
            Your original calendar won't change.
          </p>
        </FormModal>
      )}
    </Part>
  );
}
