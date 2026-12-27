"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { shortName } from "../utils/api/organizations";
import { loadCourseNames } from "../utils/names";
import { findOrgs, type OrgOption } from "../utils/orgSearch";
import { CourseNumber } from "./host/HostMark";
import { buttonClass } from "./ui/Button";
import { SearchInput } from "./ui/Field";
import { LoadError, Skeleton } from "./ui/States";

/** Finds courses and follows them. Keeps the focus, so that several can be added in a row. */
export default function CourseSearch({ autoFocus = false }: { autoFocus?: boolean }) {
  const { followed, follow } = useSchedule();
  const [options, setOptions] = useState<OrgOption[]>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState<number[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const load = () => {
    setFailed(false);
    loadCourseNames()
      .then(setOptions)
      .catch((error) => {
        console.error("Failed to load the courses", error);
        setFailed(true);
      });
  };

  const results = useMemo(() => findOrgs(options ?? [], query), [options, query]);
  const isSearching = query.trim() !== "";

  useEffect(() => {
    if (results.length > 0) box.current?.scrollIntoView({ block: "nearest" });
  }, [results]);

  const add = async ({ id }: OrgOption) => {
    if (followed.has(id) || adding.includes(id)) return;
    // Selected, so that typing starts the next search right away.
    input.current?.select();
    setAdding((prev) => [...prev, id]);
    await follow(id);
    setAdding((prev) => prev.filter((other) => other !== id));
    setQuery((now) => (now === query ? "" : now));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move) setActive((prev) => Math.min(Math.max(prev + move, 0), results.length - 1));
    else if (event.key === "Enter" && results[active]) void add(results[active]);
    else if (event.key === "Escape") setQuery("");
    else return;
    event.preventDefault();
  };

  return (
    <div ref={box} className="scroll-my-4 pb-2 pt-1">
      <SearchInput
        ref={input}
        label="Add a course"
        placeholder="Add a course"
        autoFocus={autoFocus}
        autoComplete="off"
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls={listId}
        aria-activedescendant={results[active] && `${listId}-${results[active].id}`}
        value={query}
        onFocus={load}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      {isSearching && failed && <LoadError onRetry={load}>Couldn't load courses.</LoadError>}
      {isSearching && !options && !failed && (
        <div className="space-y-4 px-2 py-4">
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      )}
      <ul id={listId} role="listbox" aria-label="Matching courses" className="-mx-2 mt-2">
        {results.map((option, index) => (
          <li
            key={option.id}
            id={`${listId}-${option.id}`}
            role="option"
            aria-selected={index === active}
            aria-disabled={followed.has(option.id)}
            className={`mb-1 flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-2 py-1.5 text-14 ${
              index === active ? "bg-fill" : ""
            }`}
            onMouseMove={() => setActive(index)}
            // Keeps the focus, and the phone's keyboard, in the search box.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void add(option)}
          >
            <span className="line-clamp-2 min-w-0 flex-1">
              <CourseNumber id={option.id} number={shortName(option.name)} size={17} />{" "}
              {option.name.slice(shortName(option.name).length + 1)}
            </span>
            {followed.has(option.id) ? (
              <span className="text-13 text-muted">Added</span>
            ) : (
              <span
                className={`${buttonClass({ variant: "outline", size: "sm" })} ${
                  adding.includes(option.id) ? "opacity-50" : ""
                }`}
              >
                Add
              </span>
            )}
          </li>
        ))}
      </ul>
      {isSearching && options && results.length === 0 && (
        <p role="status" className="py-3 text-14 text-muted">
          {`No courses match "${query.trim()}"`}
        </p>
      )}
    </div>
  );
}
