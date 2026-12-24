"use client";
import { formatTimeRange } from "~/app/utils/dateService";
import { useState, useEffect, useRef } from "react";
import dayjs from "dayjs";
import { useAuth } from "~/context/AuthContext";
import { FiSearch } from "react-icons/fi";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { useTheme } from "next-themes";

import { EventClickArg } from "@fullcalendar/core";
import { EventType } from "../types/EventType";
import { useEventState } from "../../context/EventStateContext";
import LocationLink from "./LocationLink";

import React from "react";
import dynamic from "next/dynamic";
import { type EventFilters, EVENTS_PER_PAGE, fetchAllTags, fetchEvents } from "../utils/api/events";

// The control's styles depend on the theme, which is only known in the browser, so it is not server-rendered.
const Select = dynamic(() => import("react-select"), { ssr: false });

type OptionType = {
  value: number;
  label: string;
};

type EventTypeOption = {
  value: string | null;
  label: string;
};

const EVENT_TYPE_OPTIONS: EventTypeOption[] = [
  { value: null, label: "All" },
  { value: "ACADEMIC", label: "Academic" },
  { value: "CLUB", label: "Club" },
  { value: "CAREER", label: "Career" },
];

const NO_FILTERS: EventFilters = { term: "", tags: "", date: "", event_type: null, page: 1 };

function SkeletonEventCard() {
  return (
    <div className="animate-pulse p-4 border rounded-lg mb-2 bg-white dark:bg-transparent space-y-3">
      <p className="text-sm text-gray-400">EVENT</p>
      {/* <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
      <div className="h-3 bg-gray-200 rounded w-1/2"></div> */}
      <p className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></p>
      <p className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4"></p>
      <p className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-2/5"></p>
      <div className="flex">
        <p className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-1/5 mr-2"></p>
        <p className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-1/5"></p>
      </div>
    </div>
  );
}

export default function SearchResultsSidebar() {
  const { isSignedIn } = useAuth();
  const { resolvedTheme: theme } = useTheme();
  const [allTags, setAllTags] = useState<{ id: number; name: string }[]>([]);
  const [selectedTags, setSelectedTags] = useState<OptionType[]>([]);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [filters, setFilters] = useState(NO_FILTERS);
  // The last page that loaded, and the filters it answers.
  const [results, setResults] = useState<{
    filters: EventFilters;
    events: EventType[];
    total: number;
  } | null>(null);
  const [failedFilters, setFailedFilters] = useState<EventFilters | null>(null);
  const { openDetails, toggleAdded, savedEventIds } = useEventState();

  const changeFilter = (change: Partial<EventFilters>) =>
    setFilters((prev) => ({ ...prev, page: 1, ...change }));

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
    <div ref={listTop} className="px-8 py-3">
      {/* Search Bar */}
      <div className="relative flex items-center w-full my-3">
        <FiSearch className="absolute left-3 text-gray-500 dark:text-gray-300" size={16} />
        <input
          type="text"
          placeholder="Search events..."
          className="w-full h-10 px-4 pl-10 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-gray-700 dark:border-gray-600 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors focus:outline-none focus:ring-1 focus:ring-gray-400"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      {/* filter bar */}
      <div className="flex flex-col gap-2 mb-4 w-full">
        <div className="flex items-center gap-2">
          <div className="flex-1">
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
          </div>
          <div className="flex-1">
            <div className="[&_.react-datepicker-wrapper]:block [&_.react-datepicker-wrapper]:w-full [&_.react-datepicker__input-container]:block [&_.react-datepicker__input-container]:w-full w-full">
              <DatePicker
                className="w-full h-10 px-4 py-2 text-sm border border-gray-300 rounded-lg bg-white dark:bg-gray-700 dark:border-gray-600 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors focus:outline-none focus:ring-1 focus:ring-gray-400"
                selected={selectedDate}
                onChange={(date) => {
                  setSelectedDate(date);
                  changeFilter({ date: date ? dayjs(date).format("YYYY-MM-DD") : "" });
                }}
                placeholderText="Date"
                isClearable
              />
            </div>
          </div>
        </div>

        {/* Event type filter */}
        <div className="flex flex-wrap items-center gap-2">
          {EVENT_TYPE_OPTIONS.map((option) => (
            <button
              key={option.label}
              onClick={() => changeFilter({ event_type: option.value })}
              className={`px-3 py-1 text-sm rounded-full border transition-colors ${
                filters.event_type === option.value
                  ? "bg-blue-500 text-white border-blue-500"
                  : "bg-white dark:bg-gray-700 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-600"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {/* event cards */}
      <div>
        {failed ? (
          <p className="p-3 text-gray-500">
            Could not load events.{" "}
            <button className="underline" onClick={() => setFilters({ ...filters })}>
              Try again
            </button>
          </p>
        ) : !results ? (
          Array.from({ length: 3 }).map((_, i) => <SkeletonEventCard key={i} />)
        ) : (
          <ul className={`space-y-3 ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
            {results.events.length === 0 && (
              <li className="p-3 rounded text-gray-500 italic">No matching events found.</li>
            )}
            {results.events.map((event) => (
              <li
                key={event.id}
                className="p-3 rounded border border-gray-200 dark:border-gray-700"
              >
                {event.event_type && <p className="text-sm text-gray-400">{event.event_type}</p>}
                <p className="text-lg">{event.title}</p>
                <p className="text-base text-gray-500">
                  {formatTimeRange(
                    event.start_datetime,
                    event.end_datetime,
                    event.event_timezone,
                    event.is_all_day,
                  )}
                </p>
                <p className="text-base text-gray-500">
                  <LocationLink location={event.location} />
                </p>
                <button
                  // onClick={() => toggleAdded(event.id)}
                  onClick={() => toggleAdded(event)}
                  className={`mt-2 px-3 py-1.5 rounded-lg ${
                    savedEventIds.has(event.id) ? "bg-blue-300" : "bg-blue-500" //event.user_saved
                  } text-white`}
                >
                  {savedEventIds.has(event.id) ? "Remove" : "Add"}
                </button>
                <button
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    openDetails(event.id, event, { x: rect.right, y: rect.top, anchorRect: rect });
                  }}
                  className="mt-2 mx-2 px-3 py-1.5 rounded-lg bg-gray-200 dark:bg-gray-700 dark:text-white hover:bg-gray-300 dark:hover:bg-gray-600"
                >
                  Learn more
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Pagination Controls */}
      {!failed && totalPages > 1 && (
        <div className="flex justify-center items-center gap-2 mt-6">
          <button
            onClick={() => changePage(filters.page - 1)}
            disabled={filters.page === 1}
            className="px-3 py-1 rounded bg-gray-200 dark:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Previous
          </button>
          <span className="text-sm text-gray-600 dark:text-gray-400">
            Page {filters.page} of {totalPages} ({results?.total} events)
          </span>
          <button
            onClick={() => changePage(filters.page + 1)}
            disabled={filters.page >= totalPages}
            className="px-3 py-1 rounded bg-gray-200 dark:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
