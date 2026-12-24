import { useMemo, useState } from "react";
import Button from "@components/ui/Button";
import { SearchInput } from "@components/ui/Field";
import { MenuItem } from "@components/ui/Menu";
import { useEventState } from "~/context/EventStateContext";
import { useToast } from "~/context/ToastContext";
import { useOpen } from "../hooks/useOpen";
import { openOf } from "../utils/open";
import type { EventType } from "../types/EventType";
import { deleteEvent, fetchEvent, fetchTagsForEvent } from "../utils/api/events";
import { toSession } from "../utils/event";
import { formatTimeRange } from "../utils/dateService";
import type { EventOccurrence } from "../utils/types";
import type { SectionProps } from "./ClubManager";
import { eventIds, splitEvents, type ClubEvent } from "./events";
import { failure } from "./failure";
import { count, FormModal, Row, Rows, Section } from "./parts";

const SEARCH_FROM = 10;

const day = (event: EventOccurrence) =>
  formatTimeRange(event.start_datetime, event.start_datetime, event.event_timezone, true);

type Removal = { event: ClubEvent; ids: number[]; what: string };

export default function EventsSection({
  org,
  data,
  canEdit,
  reload,
  actions,
}: SectionProps & {
  /** The ways to begin: add an event, link a calendar. */
  actions: { add: () => void; link: () => void } | null;
}) {
  const [search, setSearch] = useState("");
  const [showPast, setShowPast] = useState(false);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const { openUpdate } = useEventState();
  const { show } = useOpen();
  const toast = useToast();

  const { upcoming, past } = useMemo(() => splitEvents(data.events), [data.events]);
  const term = search.trim().toLowerCase();
  const matches = ({ next }: ClubEvent) =>
    `${next.title} ${next.location ?? ""}`.toLowerCase().includes(term);
  const shown = upcoming.filter(matches);
  const shownPast = past.filter(matches);

  const edit = async (event: EventOccurrence) => {
    try {
      openUpdate(
        ...(await Promise.all([fetchEvent(event.event_id), fetchTagsForEvent(event.event_id)])),
      );
    } catch (err) {
      toast({ message: failure(err, `${event.title} could not be opened. Try again.`) });
    }
  };

  const row = (event: ClubEvent, isPast: boolean) => {
    const { next, events, rhythm, dates } = event;
    const latest = events.at(-1)!;
    const ids = eventIds(event);
    const category =
      data.categories.length > 1 && data.categories.find((c) => c.id === next.category_id)?.name;

    const menu =
      ids.length === 1 ? (
        <>
          <MenuItem onClick={() => void edit(next)}>Edit</MenuItem>
          <MenuItem
            danger
            onClick={() =>
              setRemoval({
                event,
                ids,
                what:
                  next.recurrence === "ONETIME"
                    ? `${next.title} on ${day(next)}`
                    : `Every date of ${next.title}, past ones too,`,
              })
            }
          >
            Remove
          </MenuItem>
        </>
      ) : (
        <>
          {!isPast && (
            <>
              <MenuItem onClick={() => void edit(next)}>Edit {day(next)}</MenuItem>
              <MenuItem
                danger
                onClick={() =>
                  setRemoval({ event, ids: [next.event_id], what: `${next.title} on ${day(next)}` })
                }
              >
                Remove {day(next)}
              </MenuItem>
            </>
          )}
          <MenuItem
            danger
            onClick={() =>
              setRemoval({
                event,
                ids,
                what: `All ${events.length} ${isPast ? "past" : "upcoming"} dates of ${next.title}`,
              })
            }
          >
            Remove all {events.length} dates
          </MenuItem>
        </>
      );

    return (
      <Row
        key={next.id}
        name={next.title}
        menu={events.every((e) => canEdit(e.category_id)) && menu}
      >
        <div className="md:grid md:grid-cols-[minmax(0,1fr)_18rem] md:gap-x-6">
          <button
            type="button"
            className="text-left font-medium hover:underline"
            onClick={(e) =>
              show(
                openOf(
                  toSession({
                    ...next,
                    id: next.event_id,
                    org: org.name,
                    org_type: org.type,
                  } as unknown as EventType),
                ),
              )
            }
          >
            {next.title}
          </button>
          <div className="text-muted md:col-start-2 md:row-span-3 md:row-start-1">
            {isPast ? (
              <p>
                {events.length > 1 && "Last on "}
                {day(latest)}
              </p>
            ) : (
              <>
                {rhythm.map(({ days, hours }) => (
                  <p key={days + hours}>{[days, hours].filter(Boolean).join(", ")}</p>
                ))}
                <p>{rhythm.length > 0 ? `Next ${day(next)}` : dates[0]}</p>
                {rhythm.length === 0 && dates.length > 1 && (
                  <p>and {count(dates.length - 1, "more date")}</p>
                )}
              </>
            )}
          </div>
          {next.location && <p className="text-muted">{next.location}</p>}
          {category && <p className="text-muted">{category}</p>}
        </div>
      </Row>
    );
  };

  const isLinked =
    removal !== null && data.links.some((link) => link.url === removal.event.next.source_url);

  return (
    <Section
      title="Events"
      action={
        actions &&
        upcoming.length > 0 && (
          <Button variant="primary" size="sm" className="max-md:h-11" onClick={actions.add}>
            Add event
          </Button>
        )
      }
    >
      {upcoming.length + past.length >= SEARCH_FROM && (
        <SearchInput
          label="Search events"
          placeholder="Search events"
          className="mb-1"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      {upcoming.length === 0 && (
        <div className="py-2 text-sm">
          <p className="text-muted">
            {past.length > 0
              ? "Nothing is coming up. Add what is next, or link the calendar you already keep."
              : "No events yet. Add one, or link the calendar you already keep and its events appear here."}
          </p>
          {actions && (
            <div className="mt-3 flex gap-2">
              <Button variant="primary" onClick={actions.add}>
                Add event
              </Button>
              <Button onClick={actions.link}>Link calendar</Button>
            </div>
          )}
        </div>
      )}
      <Rows>{shown.map((event) => row(event, false))}</Rows>
      {term && shown.length + shownPast.length === 0 && (
        <p className="py-2 text-sm text-muted">No event matches.</p>
      )}
      {past.length > 0 && !term && (
        <Button
          variant="quiet"
          size="sm"
          className="-ml-3 mt-2 max-md:h-11"
          aria-expanded={showPast}
          onClick={() => setShowPast(!showPast)}
        >
          {showPast ? "Hide past events" : "Past events"}
        </Button>
      )}
      {(showPast || term) && <Rows>{shownPast.map((event) => row(event, true))}</Rows>}

      {removal && (
        <FormModal
          title={`Remove ${removal.event.next.title}?`}
          submit="Remove"
          danger
          onFail="It could not be removed. Try again."
          onClose={() => setRemoval(null)}
          onSubmit={async () => {
            try {
              for (const id of removal.ids) await deleteEvent(id);
            } finally {
              await reload();
            }
          }}
        >
          <p>
            {removal.what} {removal.ids.length > 1 ? "are" : "is"} deleted, also for students who
            added it. This cannot be undone.
          </p>
          {isLinked && (
            <p>
              It comes from a linked calendar. Delete it there too, or the next sync adds it back.
            </p>
          )}
        </FormModal>
      )}
    </Section>
  );
}
