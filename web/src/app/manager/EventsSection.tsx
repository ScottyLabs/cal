import { useMemo, useState } from "react";
import FormModal from "@components/FormModal";
import Button from "@components/ui/Button";
import OpenLink from "@components/OpenLink";
import { SearchInput } from "@components/ui/Field";
import { MenuItem } from "@components/ui/Menu";
import { useDraft } from "~/context/DraftContext";
import { openOf } from "../utils/open";
import { deleteEvent } from "../utils/api/events";
import { toSession } from "../utils/event";
import { formatTimeRange } from "../utils/dateService";
import { placeText } from "../utils/places";
import type { EventOccurrence } from "../utils/types";
import type { SectionProps } from "./ClubManager";
import { eventIds, splitEvents, type ClubEvent } from "./events";
import { failure } from "./failure";
import { count, Row, Rows, Section } from "./parts";

const SEARCH_FROM = 10;

const day = (event: EventOccurrence) =>
  formatTimeRange(event.start_datetime, event.start_datetime, event.event_timezone, true);

/** `coming`: what someone who goes sees as canceled. */
type Deletion = { event: ClubEvent; ids: number[]; what: string; coming?: "it" | "upcoming dates" };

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
  const [deleting, setDeleting] = useState<Deletion | null>(null);
  const { edit } = useDraft();

  const { upcoming, past } = useMemo(() => splitEvents(data.events), [data.events]);
  const term = search.trim().toLowerCase();
  const matches = ({ next }: ClubEvent) =>
    `${next.title} ${next.location ?? ""}`.toLowerCase().includes(term);
  const shown = upcoming.filter(matches);
  const shownPast = past.filter(matches);

  const row = (event: ClubEvent, isPast: boolean) => {
    const { next, events, rhythm, dates } = event;
    const latest = events.at(-1)!;
    const place = placeText(next.location);
    const ids = eventIds(event);
    const session = toSession({
      ...next,
      id: next.event_id,
      org_id: String(next.org_id),
      org: org.name,
      org_type: org.type,
    });
    const category =
      data.categories.length > 1 && data.categories.find((c) => c.id === next.category_id)?.name;

    const menu =
      ids.length === 1 ? (
        <>
          <MenuItem onClick={() => void edit(next.event_id, session.day)}>Edit</MenuItem>
          <MenuItem
            danger
            onClick={() =>
              setDeleting({
                event,
                ids,
                what:
                  next.recurrence === "ONETIME"
                    ? `${next.title} on ${day(next)}`
                    : `All dates of ${next.title}, including past ones,`,
                coming:
                  next.recurrence === "ONETIME" ? (isPast ? undefined : "it") : "upcoming dates",
              })
            }
          >
            Delete
          </MenuItem>
        </>
      ) : (
        <>
          {!isPast && (
            <>
              <MenuItem onClick={() => void edit(next.event_id, session.day)}>
                Edit {day(next)}
              </MenuItem>
              <MenuItem
                danger
                onClick={() =>
                  setDeleting({
                    event,
                    ids: [next.event_id],
                    what: `${next.title} on ${day(next)}`,
                    coming: "it",
                  })
                }
              >
                Delete {day(next)}
              </MenuItem>
            </>
          )}
          <MenuItem
            danger
            onClick={() =>
              setDeleting({
                event,
                ids,
                what: `All ${events.length} ${isPast ? "past" : "upcoming"} dates of ${next.title}`,
                coming: isPast ? undefined : "upcoming dates",
              })
            }
          >
            Delete all {events.length} dates
          </MenuItem>
        </>
      );

    return (
      <Row
        key={next.id}
        name={next.title}
        // Classes are the same as in the Schedule of Classes.
        menu={events.every((e) => canEdit(e.category_id) && !e.is_class) && menu}
      >
        <div className="md:grid md:grid-cols-[minmax(0,1fr)_18rem] md:gap-x-6">
          <OpenLink
            to={openOf(session)}
            className="font-semibold underline-offset-2 hover:underline max-md:py-1"
          >
            {next.title}
          </OpenLink>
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
          {place && <p className="text-muted">{place}</p>}
          {category && <p className="text-muted">{category}</p>}
        </div>
      </Row>
    );
  };

  return (
    <Section
      title="Events"
      action={
        actions &&
        upcoming.length > 0 && (
          <Button variant="primary" size="sm" onClick={actions.add}>
            Host an event
          </Button>
        )
      }
    >
      {upcoming.length + past.length >= SEARCH_FROM && (
        <SearchInput
          label="Search events"
          placeholder="Search events"
          className="mb-3"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      {upcoming.length === 0 && (
        <div className="py-2">
          <p className="text-muted">
            {past.length > 0
              ? "No upcoming events. Host one or link a calendar."
              : "No events yet. Host one, or link a calendar to import them."}
          </p>
          {actions && (
            <div className="mt-3 flex gap-2">
              <Button variant="primary" onClick={actions.add}>
                Host an event
              </Button>
              <Button onClick={actions.link}>Link calendar</Button>
            </div>
          )}
        </div>
      )}
      <Rows>{shown.map((event) => row(event, false))}</Rows>
      {term && shown.length + shownPast.length === 0 && (
        <p className="py-2 text-muted">{`No events match "${search.trim()}"`}</p>
      )}
      {past.length > 0 && !term && (
        <Button
          variant="quiet"
          size="sm"
          className="-ml-[11px] mt-2"
          aria-expanded={showPast}
          onClick={() => setShowPast(!showPast)}
        >
          {showPast ? "Hide past events" : "Show past events"}
        </Button>
      )}
      {(showPast || term) && <Rows>{shownPast.map((event) => row(event, true))}</Rows>}

      {deleting && (
        <FormModal
          title={`Delete ${deleting.event.next.title}?`}
          submit="Delete"
          danger
          onFail={failure("Couldn't delete the event. Try again.")}
          onClose={() => setDeleting(null)}
          onSubmit={async () => {
            try {
              for (const id of deleting.ids) await deleteEvent(id);
            } finally {
              await reload();
            }
          }}
        >
          <p>
            {deleting.what} will be deleted.
            {deleting.coming && ` Anyone going will see ${deleting.coming} as canceled.`} This can't
            be undone.
          </p>
          {deleting.event.next.is_imported && (
            <p>
              This event comes from TartanConnect or a linked calendar. Delete it there too, or it
              will come back.
            </p>
          )}
        </FormModal>
      )}
    </Section>
  );
}
