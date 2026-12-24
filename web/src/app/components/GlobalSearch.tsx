"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Dialog, DialogBackdrop, DialogPanel } from "@headlessui/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiSearch } from "react-icons/fi";

import { useEventState } from "~/context/EventStateContext";
import type { EventType } from "../types/EventType";
import { search, type SearchResults } from "../utils/api/search";
import { formatTimeRange } from "../utils/dateService";
import Button from "./ui/Button";
import { LoadError } from "./ui/States";

const LABEL = "Search courses, clubs and events";

type Option = {
  key: string;
  title: ReactNode;
  /** A second, muted line. */
  context?: ReactNode;
} & ({ href: string } | { event: EventType });

type Group = { heading?: string; options: Option[] };

const when = (event: NonNullable<SearchResults["clubs"][number]["next_event"]>) =>
  formatTimeRange(event.start_datetime, event.end_datetime, event.event_timezone, event.is_all_day);

function toGroups(term: string, { courses, clubs, events }: SearchResults): Group[] {
  const groups: Group[] = [
    {
      heading: "Courses",
      options: courses.map(({ id, number, name }) => ({
        key: `course-${id}`,
        title: `${number} ${name}`,
        href: `/courses/${number}`,
      })),
    },
    {
      heading: "Clubs",
      options: clubs.map(({ id, name, next_event: next }) => ({
        key: `club-${id}`,
        title: name,
        context: next && (
          <>
            <span className="min-w-0 truncate">Next: {next.title}</span>
            <span>{when(next)}</span>
          </>
        ),
        href: `/orgs/${id}`,
      })),
    },
    {
      heading: "Events",
      options: events.map((event) => ({
        key: `event-${event.id}`,
        title: event.title,
        context: (
          <>
            <span className="min-w-0 truncate">{event.org}</span>
            <span>{when(event)}</span>
          </>
        ),
        event,
      })),
    },
  ].filter(({ options }) => options.length > 0);

  if (groups.length === 0) return [];
  const all = {
    key: "all",
    title: <span className="font-normal text-muted">See all events for &quot;{term}&quot;</span>,
    href: `/explore?q=${encodeURIComponent(term)}`,
  };
  return [...groups, { options: [all] }];
}

function SearchPanel({ onClose }: { onClose: () => void }) {
  const [term, setTerm] = useState("");
  const [attempt, setAttempt] = useState(0);
  // The last answer, and the term it is for. It stays up while the next one loads.
  const [found, setFound] = useState<{ term: string; groups: Group[] } | null>(null);
  const [failedTerm, setFailedTerm] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  // Enter was pressed before the answer came.
  const openFirst = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { openDetails } = useEventState();
  const id = useId();

  const query = term.trim();
  const failed = failedTerm === query && query !== "";
  const options = found?.groups.flatMap((group) => group.options) ?? [];
  const optionId = (index: number) => `${id}-${index}`;

  const open = (option: Option, index: number) => {
    onClose();
    if ("href" in option) {
      router.push(option.href);
      return;
    }
    const anchorRect = document.getElementById(optionId(index))?.getBoundingClientRect();
    openDetails(option.event.id, option.event, anchorRect && { x: 0, y: 0, anchorRect });
  };

  useEffect(() => {
    setFailedTerm(null);
    if (!query) {
      setFound(null);
      return;
    }
    const controller = new AbortController();
    const load = async () => {
      try {
        const results = await search(query, controller.signal);
        if (controller.signal.aborted) return;
        setFound({ term: query, groups: toGroups(query, results) });
        setActive(0);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error("Failed to search:", err);
        setFailedTerm(query);
      }
    };
    const timer = setTimeout(() => void load(), 120);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, attempt]);

  useEffect(() => {
    if (openFirst.current && found?.term === query && options[0]) open(options[0], 0);
    openFirst.current = false;
  }, [found]);

  const move = (index: number) => {
    setActive(index);
    list.current?.querySelectorAll('[role="option"]')[index]?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      const option = options[active];
      if (found?.term !== query) openFirst.current = true;
      else if (option) open(option, active);
    } else if (options.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      move((active + step + options.length) % options.length);
    }
  };

  return (
    <>
      <div className="flex flex-shrink-0 items-center gap-3 px-4">
        <FiSearch aria-hidden size={16} className="flex-shrink-0 text-muted" />
        <input
          autoFocus
          role="combobox"
          aria-label={LABEL}
          aria-expanded={options.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={options.length > 0 ? optionId(active) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={100}
          placeholder={LABEL}
          value={term}
          onChange={(e) => {
            openFirst.current = false;
            setTerm(e.target.value);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-muted focus-visible:ring-0 focus-visible:ring-offset-0 md:h-12 md:text-sm"
        />
        <button type="button" onClick={onClose} className="h-11 text-sm text-muted md:hidden">
          Cancel
        </button>
      </div>
      {failed ? (
        <div className="border-t border-line px-4 py-2">
          <LoadError onRetry={() => setAttempt(attempt + 1)}>Could not search.</LoadError>
        </div>
      ) : (
        found && (
          <div
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label="Results"
            className="min-h-0 overflow-y-auto border-t border-line p-2"
          >
            {found.groups.map(({ heading, options: groupOptions }) => (
              <div key={heading ?? "all"} role="group" aria-label={heading}>
                {heading && (
                  <p aria-hidden className="px-2 pb-1 pt-2 text-[13px] font-medium text-muted">
                    {heading}
                  </p>
                )}
                {groupOptions.map((option) => {
                  const index = options.indexOf(option);
                  const row = {
                    id: optionId(index),
                    role: "option",
                    tabIndex: -1,
                    "aria-selected": index === active,
                    onMouseMove: () => setActive(index),
                    className:
                      "flex min-h-9 w-full flex-col justify-center rounded-lg px-2 py-1.5 text-left text-sm aria-selected:bg-fill max-md:min-h-11",
                  };
                  const text = (
                    <>
                      <span className="w-full truncate font-medium">{option.title}</span>
                      {option.context && (
                        <span className="flex w-full flex-wrap justify-between gap-x-4 text-[13px] text-muted">
                          {option.context}
                        </span>
                      )}
                    </>
                  );
                  return "href" in option ? (
                    <Link key={option.key} href={option.href} onClick={onClose} {...row}>
                      {text}
                    </Link>
                  ) : (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => open(option, index)}
                      {...row}
                    >
                      {text}
                    </button>
                  );
                })}
              </div>
            ))}
            {options.length === 0 && (
              <p role="status" className="px-2 py-2 text-sm text-muted">
                No courses, clubs or coming events match &quot;{found.term}&quot;
              </p>
            )}
          </div>
        )
      )}
    </>
  );
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/u.test(target.tagName));

/** Finds courses, clubs and events from any page. `compact` leaves only a button on desktop, as on phones. */
export default function GlobalSearch({ compact }: { compact: boolean }) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      const slash = e.key === "/" && !isTyping(e.target);
      const commandK = e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey);
      if ((!slash && !commandK) || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      setIsOpen(true);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <Button
        variant="quiet"
        aria-label={LABEL}
        className={`max-md:!h-11 !w-9 max-md:!w-11 !px-0 ${compact ? "" : "lg:hidden"}`}
        onClick={() => setIsOpen(true)}
      >
        <FiSearch size={18} />
      </Button>
      {!compact && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="flex h-9 w-80 items-center gap-2 rounded-lg bg-fill px-3 text-sm text-muted transition-colors hover:bg-fill-strong hover:text-ink max-lg:hidden"
        >
          <FiSearch aria-hidden size={16} />
          {LABEL}
          <kbd aria-hidden className="ml-auto font-sans">
            /
          </kbd>
        </button>
      )}
      <Dialog
        open={isOpen}
        onClose={() => setIsOpen(false)}
        aria-label="Search"
        className="relative z-50"
      >
        <DialogBackdrop className="fixed inset-0 bg-black/5 dark:bg-black/20" />
        <DialogPanel className="fixed inset-x-0 top-0 flex h-dvh flex-col bg-raised text-ink md:left-1/2 md:right-auto md:top-1 md:h-auto md:max-h-[80vh] md:w-[36rem] md:-translate-x-1/2 md:rounded-xl md:border md:border-line md:shadow-float">
          <SearchPanel onClose={() => setIsOpen(false)} />
        </DialogPanel>
      </Dialog>
    </>
  );
}
