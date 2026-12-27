import { useState } from "react";
import FormModal from "@components/FormModal";
import Button from "@components/ui/Button";
import { MenuItem } from "@components/ui/Menu";
import { useToast } from "~/context/ToastContext";
import { linkProblem } from "../utils/api/api";
import { linkCalendar, showCalendar, unlinkCalendar } from "../utils/api/linkedCalendars";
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
      const otherwise = failure("Couldn't update the calendar. Try again.");
      toast({ message: linkProblem(err) ?? otherwise(err) });
    }
    await reload();
  };

  return (
    <Section
      title="Linked calendars"
      hint={
        org.type === "COURSE"
          ? "Import office hours from your course website, or events from a calendar. Syncs every few hours."
          : "Import events from Google Calendar, Outlook or any .ics link. Syncs every few hours."
      }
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
                            linkCalendar(org.id, {
                              url: link.url,
                              category_id: link.category_id,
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
                      <MenuItem onClick={() => void change(showCalendar(org.id, link.id, true))}>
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
          onFail={failure("Couldn't turn off the calendar. Try again.")}
          onClose={() => setAsking(undefined)}
          onSubmit={async () => {
            await showCalendar(org.id, asking.link.id, false);
            await reload();
          }}
        >
          <p>
            It will stop syncing
            {asking.link.event_count > 0 &&
              `, and its ${count(asking.link.event_count, "event")} will be hidden from everyone, including people already going`}
            . You can turn it back on anytime.
          </p>
        </FormModal>
      )}
      {asking?.action === "remove" && (
        <FormModal
          title="Remove this calendar?"
          submit="Remove"
          danger
          onFail={failure("Couldn't remove the calendar. Try again.")}
          onClose={() => setAsking(undefined)}
          onSubmit={async () => {
            await unlinkCalendar(org.id, asking.link.id);
            await reload();
          }}
        >
          <p>
            {asking.link.event_count > 0 &&
              `This deletes ${count(asking.link.event_count, "event")} from CMU Cal. Anyone going will see upcoming ones as canceled. `}
            Your original calendar won't change.
          </p>
        </FormModal>
      )}
    </Section>
  );
}
