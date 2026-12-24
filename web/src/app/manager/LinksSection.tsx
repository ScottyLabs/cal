import { useState } from "react";
import FormModal from "@components/FormModal";
import Button from "@components/ui/Button";
import { MenuItem } from "@components/ui/Menu";
import { useToast } from "~/context/ToastContext";
import { readIcalLink } from "../utils/api/events";
import { deleteCalendarSource, toggleCalendarSource } from "../utils/api/organizations";
import type { CalendarSourceType } from "../utils/types";
import type { SectionProps } from "./ClubManager";
import { failure } from "./failure";
import { linkName, linkStatus } from "./links";
import { count, Row, Rows, Section } from "./parts";

export default function LinksSection({
  org,
  data,
  canEdit,
  reload,
  onAdd,
}: SectionProps & { onAdd: (() => void) | null }) {
  const [asking, setAsking] = useState<{ action: "off" | "remove"; link: CalendarSourceType }>();
  const toast = useToast();

  const change = async (request: Promise<unknown>) => {
    try {
      await request;
    } catch (err) {
      toast({ message: failure("The calendar link could not be changed. Try again.")(err) });
    }
    await reload();
  };

  return (
    <Section
      title="Calendar links"
      hint="Events from Google Calendar, Outlook or any .ics address. Read again every few hours."
      action={
        onAdd && (
          <Button size="sm" onClick={onAdd}>
            Link calendar
          </Button>
        )
      }
    >
      <Rows>
        {data.links.map((link) => {
          const failed = link.active && link.last_sync_status === "error";
          return (
            <Row
              key={link.id}
              name={linkName(link.url)}
              menu={
                canEdit(link.category_id) && (
                  <>
                    {link.active && (
                      <MenuItem
                        onClick={() =>
                          void change(
                            readIcalLink({
                              gcal_link: link.url,
                              org_id: String(org.id),
                              category_id: link.category_id!,
                              event_type:
                                link.default_event_type ??
                                (org.type === "CLUB" ? "CLUB" : "ACADEMIC"),
                            }),
                          )
                        }
                      >
                        Sync now
                      </MenuItem>
                    )}
                    {link.active ? (
                      <MenuItem onClick={() => setAsking({ action: "off", link })}>
                        Turn off
                      </MenuItem>
                    ) : (
                      <MenuItem onClick={() => void change(toggleCalendarSource(org.id, link.id))}>
                        Turn on
                      </MenuItem>
                    )}
                    <MenuItem danger onClick={() => setAsking({ action: "remove", link })}>
                      Remove
                    </MenuItem>
                  </>
                )
              }
            >
              <p className="truncate font-semibold">{linkName(link.url)}</p>
              <p className={failed ? "text-now" : "text-muted"}>{linkStatus(link)}</p>
              {data.categories.length > 1 && (
                <p className="text-muted">
                  {data.categories.find((c) => c.id === link.category_id)?.name}
                </p>
              )}
            </Row>
          );
        })}
      </Rows>

      {asking?.action === "off" && (
        <FormModal
          title="Turn off this calendar?"
          submit="Turn off"
          onFail={failure("It could not be turned off. Try again.")}
          onClose={() => setAsking(undefined)}
          onSubmit={async () => {
            await toggleCalendarSource(org.id, asking.link.id);
            await reload();
          }}
        >
          <p>
            {asking.link.event_count > 0 &&
              `Students stop seeing its ${count(asking.link.event_count, "event")}, except those they added to their schedule. `}
            You can turn it on again.
          </p>
        </FormModal>
      )}
      {asking?.action === "remove" && (
        <FormModal
          title="Remove this calendar?"
          submit="Remove"
          danger
          onFail={failure("It could not be removed. Try again.")}
          onClose={() => setAsking(undefined)}
          onSubmit={async () => {
            await deleteCalendarSource(org.id, asking.link.id);
            await reload();
          }}
        >
          <p>
            {asking.link.event_count > 0 &&
              `Its ${count(asking.link.event_count, "event")} will be deleted from CMU Cal, also for students who added them. `}
            Your own calendar does not change.
          </p>
        </FormModal>
      )}
    </Section>
  );
}
