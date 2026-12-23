"use client";
import { formatTimeRange } from "~/app/utils/dateService";
import { useState, useEffect, useRef } from "react";
import dayjs from "dayjs";
import { useAuth } from "~/context/AuthContext";
import { FiSearch } from "react-icons/fi";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { useTheme } from "next-themes";
import Link from "next/link";

import { EventType } from "../types/EventType";
import { useEventState } from "../../context/EventStateContext";
import LocationLink from "./LocationLink";

import React from "react";
import dynamic from "next/dynamic";
import { type EventFilters, EVENTS_PER_PAGE, fetchAllTags, fetchEvents } from "../utils/api/events";
import { hasPage, hostPath } from "../utils/event";

// The control's styles depend on the theme, which is only known in the browser, so it is not server-rendered.
const Select = dynamic(() => import("react-select"), { ssr: false });

type OptionType = {
  value: number;
  label: string;
};

const DATE_PRESETS = {
  "Any date": () => [],
  Today: () => [dayjs()],
  // Sunday to Saturday, like the calendar.
  "This week": () => [dayjs(), dayjs().endOf("week")],
  "This weekend": () => (dayjs().day() === 0 ? [dayjs()] : [dayjs().day(6), dayjs().day(7)]),
} satisfies Record<string, () => dayjs.Dayjs[]>;

type DateChoice = keyof typeof DATE_PRESETS | "Choose dates";

const NO_FILTERS: EventFilters = {
  term: "",
  tags: "",
  start_date: "",
  end_date: "",
  event_type: "",
  page: 1,
};

const CONTROL =
  "h-10 max-md:h-11 rounded-lg border border-gray-300 bg-white px-2 text-sm hover:bg-gray-50 focus:outline-none focus:ring-1 focus:ring-gray-400 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600";

const BUTTON = "rounded-lg px-3 py-1.5 text-sm max-md:py-3";

const NEUTRAL_BUTTON = `${BUTTON} bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600`;

const CARD =
  "max-md:rounded-xl max-md:border max-md:border-gray-200 max-md:p-4 dark:max-md:border-gray-700";

function SkeletonEventCard() {
  return (
    <li className={`animate-pulse space-y-2 ${CARD}`}>
      <p className="h-3 w-12 rounded bg-gray-200 dark:bg-gray-700" />
      <p className="h-5 w-3/4 rounded bg-gray-200 dark:bg-gray-700" />
      <p className="h-4 w-1/2 rounded bg-gray-200 dark:bg-gray-700" />
      <p className="h-4 w-2/3 rounded bg-gray-200 dark:bg-gray-700" />
      <p className="h-8 w-1/2 rounded bg-gray-200 dark:bg-gray-700" />
    </li>
  );
}

function EventCard({ event }: { event: EventType }) {
  const { openDetails, toggleAdded, savedEventIds } = useEventState();
  const saved = savedEventIds.has(event.id);
  // A club event's page is its RSVP. Other pages are linked from the details.
  const canRegister = event.event_type === "CLUB" && hasPage(event);

  return (
    <li className={CARD}>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        {event.org_type === "COURSE" ? "COURSE" : "EVENT"}
      </p>
      <h3 className="break-words text-lg leading-snug">{event.title}</h3>
      <p className="text-sm text-gray-700 dark:text-gray-300">
        <Link
          href={hostPath(event)}
          className="underline decoration-gray-300 underline-offset-2 hover:decoration-current dark:decoration-gray-600"
        >
          {event.org}
        </Link>
      </p>
      <div className="text-sm text-gray-500 dark:text-gray-400">
        <p>
          {formatTimeRange(
            event.start_datetime,
            event.end_datetime,
            event.event_timezone,
            event.is_all_day,
          )}
        </p>
        {event.location && !(canRegister && event.location === "See TartanConnect") && (
          <p className="break-words">
            <LocationLink location={event.location} />
          </p>
        )}
      </div>
      <div className="mt-2 flex gap-2">
        {canRegister && (
          <a
            href={event.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className={NEUTRAL_BUTTON}
          >
            Register
          </a>
        )}
        <button
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            openDetails(event.id, event, { x: rect.right, y: rect.top, anchorRect: rect });
          }}
          className={NEUTRAL_BUTTON}
        >
          Learn more
        </button>
        <button
          onClick={() => toggleAdded(event)}
          className={`${BUTTON} text-white max-md:order-first ${
            saved ? "bg-blue-300" : "bg-blue-500 hover:bg-blue-600"
          }`}
        >
          {saved ? "Remove" : "Add"}
        </button>
      </div>
    </li>
  );
}

export default function SearchResultsSidebar() {
  const { isSignedIn } = useAuth();
  const { resolvedTheme: theme } = useTheme();
  const [allTags, setAllTags] = useState<{ id: number; name: string }[]>([]);
  const [selectedTags, setSelectedTags] = useState<OptionType[]>([]);
  const [dateChoice, setDateChoice] = useState<DateChoice>("Any date");
  const [pickedDates, setPickedDates] = useState<[Date | null, Date | null]>([null, null]);
  const [searchTerm, setSearchTerm] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  // The last page that loaded, and the filters it answers.
  const [results, setResults] = useState<{
    filters: EventFilters;
    events: EventType[];
    total: number;
  } | null>(null);
  const [failedFilters, setFailedFilters] = useState<EventFilters | null>(null);

  const changeFilter = (change: Partial<EventFilters>) =>
    setFilters((prev) => ({ ...prev, page: 1, ...change }));

  const filterDates = (start?: dayjs.Dayjs, end = start) =>
    changeFilter({
      start_date: start?.format("YYYY-MM-DD") ?? "",
      end_date: end?.format("YYYY-MM-DD") ?? "",
    });

  const chooseDates = (choice: DateChoice) => {
    setDateChoice(choice);
    setPickedDates([null, null]);
    filterDates(...(choice === "Choose dates" ? [] : DATE_PRESETS[choice]()));
  };

  const listTop = useRef<HTMLDivElement>(null);
  const changePage = (page: number) => {
    changeFilter({ page });
    listTop.current?.scrollIntoView();
  };

  // Search once typing pauses
  useEffect(() => {
    const term = searchTerm.trim();
    const timer = setTimeout(
      () => setFilters((prev) => (prev.term === term ? prev : { ...prev, page: 1, term })),
      300,
    );
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    const controller = new AbortController();
    const loadEvents = async () => {
      try {
        const data = await fetchEvents(filters, controller.signal);
        if (!controller.signal.aborted) setResults({ filters, ...data });
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error("Failed to fetch events", err);
        setFailedFilters(filters);
      }
    };
    void loadEvents();
    return () => controller.abort();
  }, [filters]);

  const failed = failedFilters === filters;
  const loading = !failed && results?.filters !== filters;
  const totalPages = Math.ceil((results?.total ?? 0) / EVENTS_PER_PAGE);

  // Fetch tags on mount
  useEffect(() => {
    const fetchTags = async () => {
      try {
        const tagsData = await fetchAllTags();
        setAllTags(tagsData);
      } catch (err) {
        console.error("Failed to fetch tags", err);
      }
    };
    if (isSignedIn) {
      void fetchTags();
    }
  }, [isSignedIn]);

  const tagOptions = allTags.map((tag) => ({
    value: tag.id,
    label: tag.name,
  }));

  return (
    <div ref={listTop} className="px-5 py-3">
      {/* Search Bar */}
      <div className="relative flex items-center w-full my-3">
        <FiSearch className="absolute left-3 text-gray-500 dark:text-gray-300" size={16} />
        <input
          type="text"
          placeholder="Search events..."
          className="w-full h-10 max-md:h-11 px-4 pl-10 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-gray-700 dark:border-gray-600 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors focus:outline-none focus:ring-1 focus:ring-gray-400"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="mb-4 flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Category"
            className={CONTROL}
            value={filters.event_type}
            onChange={(e) => changeFilter({ event_type: e.target.value })}
          >
            <option value="">Campus events</option>
            <option value="CLUB">Club</option>
            <option value="CAREER">Career</option>
            <option value="ACADEMIC">Academic</option>
          </select>
          <select
            aria-label="Date"
            className={CONTROL}
            value={dateChoice}
            onChange={(e) => chooseDates(e.target.value as DateChoice)}
          >
            {[...Object.keys(DATE_PRESETS), "Choose dates"].map((choice) => (
              <option key={choice}>{choice}</option>
            ))}
          </select>
        </div>
        {dateChoice === "Choose dates" && (
          <DatePicker
            selectsRange
            startDate={pickedDates[0]}
            endDate={pickedDates[1]}
            minDate={new Date()}
            onChange={(dates) => {
              setPickedDates(dates);
              filterDates(...dates.flatMap((date) => (date ? [dayjs(date)] : [])));
            }}
            dateFormat="MMM d"
            placeholderText="Dates"
            autoFocus
            customInput={<input inputMode="none" />}
            wrapperClassName="w-full"
            className={`${CONTROL} w-full`}
          />
        )}
        {tagOptions.length > 0 && (
          <Select
            isMulti
            options={tagOptions}
            placeholder="Tags"
            value={selectedTags}
            onChange={(selectedOptions) => {
              const tags = selectedOptions as OptionType[];
              setSelectedTags(tags);
              changeFilter({ tags: tags.map((tag) => tag.value).join(",") });
            }}
            styles={{
              control: (base) => ({
                ...base,
                minHeight: "40px",
                height: "40px",
                borderRadius: "8px",
                border: theme === "dark" ? "1px solid #4D5461" : "1px solid #D1D5DB",
                backgroundColor: theme === "dark" ? "#374151" : "white",
                "&:hover": {
                  backgroundColor: theme === "dark" ? "#4b5563" : "#f9fafb",
                },
              }),
              valueContainer: (base) => ({
                ...base,
                height: "40px",
                padding: "0 8px",
              }),
              input: (base) => ({
                ...base,
                margin: "0px",
                color: theme === "dark" ? "#ffffff" : "#1f2937",
              }),
              indicatorsContainer: (base) => ({
                ...base,
                height: "40px",
              }),
              placeholder: (base) => ({
                ...base,
                color: theme === "dark" ? "#9ca3af" : "#6b7280",
              }),
              singleValue: (base) => ({
                ...base,
                color: theme === "dark" ? "#ffffff" : "#1f2937",
              }),
              multiValue: (base) => ({
                ...base,
                backgroundColor: theme === "dark" ? "#4b5563" : "#e5e7eb",
              }),
              multiValueLabel: (base) => ({
                ...base,
                color: theme === "dark" ? "#ffffff" : "#1f2937",
              }),
              multiValueRemove: (base) => ({
                ...base,
                color: theme === "dark" ? "#9ca3af" : "#6b7280",
                "&:hover": {
                  backgroundColor: theme === "dark" ? "#6b7280" : "#d1d5db",
                  color: theme === "dark" ? "#ffffff" : "#1f2937",
                },
              }),
              menu: (base) => ({
                ...base,
                backgroundColor: theme === "dark" ? "#374151" : "white",
                border: theme === "dark" ? "1px solid #4D5461" : "1px solid #D1D5DB",
              }),
              option: (base, state) => ({
                ...base,
                backgroundColor: state.isFocused
                  ? theme === "dark"
                    ? "#4b5563"
                    : "#f5f5f5"
                  : theme === "dark"
                    ? "#374151"
                    : "white",
                color: theme === "dark" ? "#ffffff" : "#1f2937",
                "&:active": {
                  backgroundColor: theme === "dark" ? "#6b7280" : "#e5e7eb",
                },
              }),
            }}
          />
        )}
        {!failed && !!results?.total && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {results.total.toLocaleString()} found
          </p>
        )}
      </div>

      {failed ? (
        <p className="text-gray-500 dark:text-gray-400">
          Could not load events.{" "}
          <button className="underline" onClick={() => setFilters({ ...filters })}>
            Try again
          </button>
        </p>
      ) : (
        <ul
          className={`space-y-6 max-md:space-y-3 ${results && loading ? "opacity-50" : ""}`}
          aria-busy={loading}
        >
          {results
            ? results.events.map((event) => <EventCard key={event.id} event={event} />)
            : Array.from({ length: 3 }).map((_, i) => <SkeletonEventCard key={i} />)}
          {results?.total === 0 && (
            <li className="text-gray-500 dark:text-gray-400">No matching events found.</li>
          )}
        </ul>
      )}

      {/* Pagination Controls */}
      {!failed && totalPages > 1 && (
        <div className="flex justify-center items-center gap-2 mt-6">
          <button
            onClick={() => changePage(filters.page - 1)}
            disabled={filters.page === 1}
            className={`${NEUTRAL_BUTTON} disabled:cursor-not-allowed disabled:opacity-50`}
          >
            Previous
          </button>
          <span className="text-sm text-gray-600 dark:text-gray-400">
            Page {filters.page} of {totalPages}
          </span>
          <button
            onClick={() => changePage(filters.page + 1)}
            disabled={filters.page >= totalPages}
            className={`${NEUTRAL_BUTTON} disabled:cursor-not-allowed disabled:opacity-50`}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
