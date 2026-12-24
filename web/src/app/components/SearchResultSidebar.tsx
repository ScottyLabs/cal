"use client";

import { useEffect, useMemo, useState } from "react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { FiX } from "react-icons/fi";
import ExplorePane, { ListSection } from "../explore/ExplorePane";
import FilterSelect, { filterClass } from "../explore/FilterSelect";
import { DATE_PRESETS, type DateChoice, type ExploreFilters } from "../explore/useExploreFilters";
import { useCalendarEvents } from "../hooks/useCalendarEvents";
import { useRemembered } from "../hooks/useRemembered";
import type { EventType } from "../types/EventType";
import { EVENTS_PER_PAGE, fetchAllTags, fetchEvents } from "../utils/api/events";
import { dayHeading, formatHours, formatTimeRange } from "../utils/dateService";
import { groupBy } from "../utils/helpers";
import { overlapsOf } from "../utils/overlaps";
import type { TagType } from "../utils/types";
import { useGcalEvents } from "~/context/GCalEventsContext";
import EventRow from "./EventRow";
import Button from "./ui/Button";
import { Empty, LoadError, Skeleton } from "./ui/States";

const DAY = 24 * 3600_000;
const FRESH_FOR = 10 * 60_000;

type Results = {
  /** The filters these answer. */
  key: string;
  loadedAt: number;
  page: number;
  total: number;
  events: EventType[];
};

function hoursWithinDay(event: EventType) {
  const { start_datetime, end_datetime, event_timezone, is_all_day } = event;
  if (Date.parse(end_datetime) - Date.parse(start_datetime) > DAY)
    return formatTimeRange(start_datetime, end_datetime, event_timezone, is_all_day);
  return is_all_day ? "All day" : formatHours(start_datetime, end_datetime, event_timezone);
}

type EventListProps = {
  events: EventType[];
  /** What started before this day is listed as ongoing. */
  startDate: string;
  onPreview: (event: EventType | null) => void;
  onOpen: (event: EventType) => void;
};

function EventList({ events, startDate, onPreview, onOpen }: EventListProps) {
  const calendarEvents = useCalendarEvents();
  const { gcalEvents, cmuCalendarId } = useGcalEvents();

  const fits = useMemo(() => {
    const onCalendar = new Set(calendarEvents.map((event) => event.extendedProps?.event_id));
    // That Google calendar holds copies of what is already here.
    const google = gcalEvents.filter((event) => event.extendedProps.calendarId !== cmuCalendarId);
    const calendar = [...calendarEvents, ...google];
    return new Map(
      events.map((event) => [
        event.id,
        { onCalendar: onCalendar.has(event.id), overlaps: overlapsOf(event, calendar) },
      ]),
    );
  }, [events, calendarEvents, gcalEvents, cmuCalendarId]);

  const heading = (event: EventType) => {
    if (event.org_type === "COURSE" && event.event_type === "ACADEMIC") return "Classes";
    if (startDate && Date.parse(event.start_datetime) < Date.parse(`${startDate}T00:00`))
      return "Ongoing";
    return dayHeading(event.start_datetime);
  };

  return groupBy(events, heading).map((group) => {
    const title = heading(group[0]!);
    const isDay = title !== "Classes" && title !== "Ongoing";
    return (
      <ListSection key={title} title={title}>
        {group.map((event) => {
          const { onCalendar, overlaps } = fits.get(event.id)!;
          const [first, ...others] = overlaps;
          const overlap =
            first && `Overlaps ${first}${others.length ? ` and ${others.length} more` : ""}`;
          const more = (event.dates ?? 1) - 1;
          return (
            <EventRow
              key={event.id}
              event={event}
              when={
                <>
                  {isDay
                    ? hoursWithinDay(event)
                    : formatTimeRange(
                        event.start_datetime,
                        event.end_datetime,
                        event.event_timezone,
                        event.is_all_day,
                      )}
                  {more > 0 && `, ${more} more ${more === 1 ? "date" : "dates"}`}
                </>
              }
              note={[onCalendar && "On your calendar", overlap].filter(Boolean).join(". ")}
              canAdd={!onCalendar}
              onPreview={onPreview}
              onOpen={onOpen}
            />
          );
        })}
      </ListSection>
    );
  });
}

function LoadingRows() {
  return (
    <div aria-busy className="divide-y divide-line pt-4">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="space-y-2 py-4">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-3.5 w-1/3" />
          <Skeleton className="h-3.5 w-1/2" />
        </div>
      ))}
    </div>
  );
}

function DateFilter({ search }: { search: ExploreFilters }) {
  const { dateChoice, setDateChoice, pickedDates, setPickedDates } = search;
  const anyDate = () => {
    setDateChoice("Any date");
    setPickedDates([null, null]);
  };

  if (dateChoice !== "Choose dates") {
    return (
      <FilterSelect
        label="Date"
        value={dateChoice}
        onChange={(e) => setDateChoice(e.target.value as DateChoice)}
      >
        {[...Object.keys(DATE_PRESETS), "Choose dates"].map((choice) => (
          <option key={choice}>{choice}</option>
        ))}
      </FilterSelect>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <DatePicker
        selectsRange
        startDate={pickedDates[0]}
        endDate={pickedDates[1]}
        minDate={new Date()}
        onChange={setPickedDates}
        dateFormat="MMM d"
        placeholderText="Dates"
        autoFocus
        popperPlacement="bottom-end"
        customInput={<input inputMode="none" aria-label="Dates" />}
        className={`${filterClass} w-32`}
      />
      <Button
        variant="quiet"
        size="icon"
        aria-label="Any date"
        className="max-md:h-11 max-md:w-11"
        onClick={anyDate}
      >
        <FiX size={16} />
      </Button>
    </div>
  );
}

type SearchResultsSidebarProps = Pick<EventListProps, "onPreview" | "onOpen"> & {
  search: ExploreFilters;
};

/** Explore's events. */
export default function SearchResultsSidebar({
  search,
  onPreview,
  onOpen,
}: SearchResultsSidebarProps) {
  const { filters } = search;
  const key = JSON.stringify(filters);
  const [tags, setTags] = useState<TagType[]>([]);
  const [results, setResults] = useRemembered<Results | null>("explore.events", null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState<"loading" | "failed" | null>(null);

  useEffect(() => {
    fetchAllTags()
      .then(setTags)
      .catch((err) => console.error("Failed to fetch tags", err));
  }, []);

  useEffect(() => {
    if (results?.key === key && Date.now() - results.loadedAt < FRESH_FOR) return;
    const controller = new AbortController();
    fetchEvents({ ...filters, page: 1 }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setResults({ key, loadedAt: Date.now(), page: 1, ...data });
        setMore(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error("Failed to fetch events", err);
        setFailedKey(key);
      });
    return () => controller.abort();
    // `results` only matters when this mounts.
  }, [key, attempt]);

  const showMore = async (shown: Results) => {
    setMore("loading");
    try {
      const page = shown.page + 1;
      const data = await fetchEvents({ ...filters, page });
      const known = new Set(shown.events.map((event) => event.id));
      const events = [...shown.events, ...data.events.filter((event) => !known.has(event.id))];
      // The filters may have changed meanwhile.
      setResults((latest) => (latest === shown ? { ...shown, page, events } : latest));
      setMore(null);
    } catch (err) {
      console.error("Failed to fetch more events", err);
      setMore("failed");
    }
  };

  const failed = failedKey === key;
  const loading = !failed && results?.key !== key;

  return (
    <ExplorePane
      view="events"
      term={search.term}
      onTermChange={search.setTerm}
      filter={<DateFilter search={search} />}
      searchFilter={
        tags.length > 0 && (
          <FilterSelect
            label="Tag"
            value={search.tag}
            onChange={(e) => search.setTag(e.target.value)}
          >
            <option value="">Any tag</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.name}
              </option>
            ))}
          </FilterSelect>
        )
      }
    >
      <p role="status" className="sr-only">
        {!loading && !failed && `${results?.total} events`}
      </p>
      {failed ? (
        <LoadError
          onRetry={() => {
            setFailedKey(null);
            setAttempt((n) => n + 1);
          }}
        >
          Could not load events.
        </LoadError>
      ) : !results ? (
        <LoadingRows />
      ) : (
        <div aria-busy={loading} className={loading ? "opacity-50" : ""}>
          <EventList
            events={results.events}
            startDate={filters.start_date}
            onPreview={onPreview}
            onOpen={onOpen}
          />
          {results.total === 0 && (
            <Empty action={<Button onClick={search.clear}>Show all events</Button>}>
              No events found.
            </Empty>
          )}
          {results.page * EVENTS_PER_PAGE < results.total && (
            <div className="border-t border-line pt-4">
              {more === "failed" && <p className="mb-3 text-sm">Could not load more events.</p>}
              <Button
                className="max-md:h-11 max-md:w-full"
                disabled={loading || more === "loading"}
                onClick={() => void showMore(results)}
              >
                Show more
              </Button>
            </div>
          )}
        </div>
      )}
    </ExplorePane>
  );
}
