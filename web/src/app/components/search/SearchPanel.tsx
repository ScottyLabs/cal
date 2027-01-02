"use client";

import {
  type KeyboardEvent,
  type MouseEvent,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useOpen } from "../../hooks/useOpen";
import { useData } from "../../data/useData";
import {
  useCourseNames,
  useFindableEvents,
  usePastEvents,
  useSearchIndex,
} from "../../data/useSearchable";
import { fromKey } from "../../utils/days";
import { fetchPlans } from "../../utils/api/plans";
import { leave } from "../../utils/leaving";
import HostMark, { CourseNumber } from "../host/HostMark";
import OpenLink from "../OpenLink";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { LoadError } from "../ui/States";
import { dayOptions, findOptions, type Option, ownOptions, pageOf, toLists } from "./options";
import { useAppOptions } from "./useAppOptions";

export const LABEL = "Search courses, clubs and events";

const NOTHING: Option[] = [];

/** The search box and what it finds. Until something is typed, what they still have to find a time for, what the app can do, and on a phone their courses and clubs. */
export default function SearchPanel({ onClose }: { onClose: () => void }) {
  const { isSignedIn } = useAuth();
  const { courses, clubs } = useSchedule();
  const [term, setTerm] = useState("");
  const [active, setActive] = useState(0);
  // Enter was pressed before what they typed was found, with or without the command key.
  const pending = useRef<{ wide: boolean } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { show } = useOpen();
  const id = useId();

  // Typing stays fast while what is found follows.
  const query = useDeferredValue(term.trim());
  const { academicDates: dates, goTo } = useCalendar();
  const { data: plans } = useData(isSignedIn ? "me/plans" : "", fetchPlans);
  const courseNames = useCourseNames();
  const index = useSearchIndex();
  const { events } = useFindableEvents();
  const past = usePastEvents(isSignedIn, events);
  // On a computer the courses and clubs are beside it already.
  const isMobile = useIsMobile();
  const own = useMemo(
    () => (isMobile ? ownOptions(courses, clubs, plans ?? []) : ownOptions([], [], plans ?? [])),
    [isMobile, courses, clubs, plans],
  );
  const lists = useMemo(() => {
    if (!courseNames.data || !events || !index.data) return undefined;
    const { hosts } = index.data;
    return toLists({ courses: courseNames.data, events, past, hosts, dates, plans: plans ?? [] });
  }, [courseNames.data, events, past, index.data, dates, plans]);
  const ofApp = useAppOptions(query);
  const days = dayOptions(query, isSignedIn);
  const isKnown = ofApp.length + days.length > 0;
  const results = useMemo(
    () => query && lists && findOptions(lists, query, isKnown),
    [query, lists, isKnown],
  );
  const found = results && [...ofApp, ...days, ...results];
  const options = found || (query ? NOTHING : [...own, ...ofApp]);
  const failed = query !== "" && !lists && !!(courseNames.error || index.error);
  const optionId = (index: number) => `${id}-${index}`;

  const choose = (option: Option, wide: boolean) => {
    onClose();
    if ("act" in option) return option.act();
    if ("day" in option && option.day) goTo(fromKey(option.day));
    if ("to" in option && !wide) show(option.to);
    else leave(() => router.push(pageOf(option)));
  };

  useEffect(() => {
    if (pending.current && lists && options[0]) choose(options[0], pending.current.wide);
    pending.current = null;
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only when something else is found
  }, [lists, query]);

  const move = (index: number) => {
    setActive(index);
    list.current?.querySelectorAll('[role="option"]')[index]?.scrollIntoView({ block: "nearest" });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      const wide = e.metaKey || e.ctrlKey;
      const option = options[active];
      if (term.trim() !== query || (query && !lists)) pending.current = { wide };
      else if (option) choose(option, wide);
    } else if (options.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      move((active + step + options.length) % options.length);
    }
  };

  return (
    <>
      <div className="flex items-center border-b border-line">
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
          placeholder="Search"
          value={term}
          onChange={(e) => {
            pending.current = null;
            setTerm(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          className="block h-14 min-w-0 flex-1 bg-transparent px-5 text-17 text-ink placeholder:text-faint focus-visible:ring-0 focus-visible:ring-offset-0 max-md:text-16"
        />
        <Button variant="quiet" className="mr-1.5 md:hidden" onClick={onClose}>
          Cancel
        </Button>
      </div>
      {failed ? (
        <div className="px-5 py-2">
          <LoadError onRetry={index.retry}>Couldn't load results.</LoadError>
        </div>
      ) : (
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label={query ? "Results" : "Suggestions"}
          className="relative max-h-[min(560px,76vh)] overflow-y-auto p-1.5 empty:hidden"
        >
          {options.map((option, index) => {
            const { title, note } = option;
            const line = {
              id: optionId(index),
              role: "option",
              tabIndex: -1,
              "aria-selected": index === active,
              onMouseMove: () => setActive(index),
              onClick: (e: MouseEvent) => {
                // The page then opens in a new tab, and the search stays for the next one.
                if (!e.metaKey && !e.ctrlKey) onClose();
              },
              className:
                "flex items-center gap-3 rounded-control px-3.5 py-2 max-md:min-h-10 aria-selected:bg-fill-strong",
            };
            const end = <span className="ml-auto flex-shrink-0 text-muted">{note}</span>;
            if (!("to" in option)) {
              const { icon = "clock" } = option;
              const row = (
                <>
                  <Icon name={icon} className="mx-1 text-faint" />
                  <span className="min-w-0 truncate font-medium">{title}</span>
                  {end}
                </>
              );
              if ("act" in option) {
                return (
                  <button
                    key={title}
                    type="button"
                    {...line}
                    className={`${line.className} w-full text-left`}
                    onClick={() => choose(option, false)}
                  >
                    {row}
                  </button>
                );
              }
              return (
                <Link
                  key={`${option.path}/${title}`}
                  href={option.path}
                  {...line}
                  onClick={(e) => {
                    if (option.day && !e.metaKey && !e.ctrlKey) goTo(fromKey(option.day));
                    line.onClick(e);
                  }}
                >
                  {row}
                </Link>
              );
            }
            const { to, host } = option;
            return (
              <OpenLink key={`${to.kind} ${pageOf(option)}`} to={to} {...line}>
                {to.kind !== "course" && <HostMark {...host} size={24} />}
                <span className="min-w-0 truncate font-medium">
                  {to.kind === "course" && (
                    <>
                      <CourseNumber id={host.id} number={to.number} size={16} />
                      {"\u2002"}
                    </>
                  )}
                  {title}
                  {option.about && (
                    <span className="block truncate text-12 font-normal leading-4 text-muted">
                      <span className="sr-only">, </span>
                      {option.about}
                    </span>
                  )}
                </span>
                {end}
              </OpenLink>
            );
          })}
        </div>
      )}
      {!failed && found && options.length === 0 && (
        <p role="status" className="px-5 py-5 text-muted">
          {`No results for "${query}"`}
        </p>
      )}
    </>
  );
}
