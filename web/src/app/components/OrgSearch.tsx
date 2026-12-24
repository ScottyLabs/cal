"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useUser } from "~/context/UserContext";
import { getClubOrganizations, getCourseOrgs } from "../utils/api/organizations";
import { findOrgs, toOption, type OrgOption } from "../utils/orgSearch";
import OrgName from "./OrgName";
import { buttonClass } from "./ui/Button";
import { SearchInput } from "./ui/Field";
import { LoadError, Skeleton } from "./ui/States";

const KINDS = {
  course: {
    plural: "courses",
    placeholder: "Number or title",
    fetch: async () => (await getCourseOrgs()).map((org) => toOption(Number(org.id), org.label)),
  },
  club: {
    plural: "clubs",
    placeholder: "Club name",
    fetch: async () =>
      (await getClubOrganizations()).map((org) => toOption(org.id, org.name, org.description)),
  },
};
type Kind = keyof typeof KINDS;

// Thousands of rows, the same for everyone: fetched once, when a search first opens.
const lists: Partial<Record<Kind, Promise<OrgOption[]>>> = {};

function loadOptions(kind: Kind) {
  return (lists[kind] ??= KINDS[kind]
    .fetch()
    .then((options) => options.sort((a, b) => a.name.localeCompare(b.name)))
    .catch((error) => {
      delete lists[kind];
      throw error;
    }));
}

/** Finds courses or clubs and adds them to the schedule. Stays open, so that several can be added in a row. */
export default function OrgSearch({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const { courses, clubs, addOrg } = useUser();
  const [options, setOptions] = useState<OrgOption[]>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [adding, setAdding] = useState<number[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const { plural, placeholder } = KINDS[kind];

  const load = useCallback(() => {
    setFailed(false);
    loadOptions(kind)
      .then(setOptions)
      .catch((error) => {
        console.error("Failed to load", kind, error);
        setFailed(true);
      });
  }, [kind]);
  useEffect(load, [load]);

  const results = useMemo(() => findOrgs(options ?? [], query), [options, query]);
  const added = new Set([...courses, ...clubs].map((org) => org.org_id));

  useEffect(() => {
    box.current?.scrollIntoView({ block: "nearest" });
  }, [results]);

  const add = async ({ id }: OrgOption) => {
    if (added.has(id) || adding.includes(id)) return;
    // Selected, so that typing starts the next search right away.
    input.current?.select();
    setAdding((prev) => [...prev, id]);
    await addOrg(id);
    setAdding((prev) => prev.filter((other) => other !== id));
    setQuery((now) => (now === query ? "" : now));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (move) setActive((prev) => Math.min(Math.max(prev + move, 0), results.length - 1));
    else if (event.key === "Enter" && results[active]) void add(results[active]);
    else if (event.key === "Escape") onClose();
    else return;
    event.preventDefault();
  };

  const searching = query.trim() !== "";

  return (
    <div ref={box} className="scroll-my-4 pb-2">
      <SearchInput
        ref={input}
        label={`Search ${plural}`}
        placeholder={placeholder}
        autoFocus
        autoComplete="off"
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls={listId}
        aria-activedescendant={results[active] && `${listId}-${results[active].id}`}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      {failed && <LoadError onRetry={load}>{`The ${plural} did not load.`}</LoadError>}
      {searching && !options && !failed && (
        <div className="space-y-4 px-2 py-4">
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      )}
      <ul id={listId} role="listbox" aria-label={`Matching ${plural}`} className="-mx-2 mt-2">
        {results.map((option, index) => (
          <li
            key={option.id}
            id={`${listId}-${option.id}`}
            role="option"
            aria-selected={index === active}
            aria-disabled={added.has(option.id)}
            className={`mb-1 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm ${
              index === active ? "bg-fill" : ""
            }`}
            onMouseMove={() => setActive(index)}
            // Keeps the focus, and the phone's keyboard, in the search box.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void add(option)}
          >
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2">
                <OrgName name={option.name} />
              </span>
              {option.description && (
                <span className="block truncate text-[13px] text-muted">{option.description}</span>
              )}
            </span>
            {added.has(option.id) ? (
              <span className="text-[13px] text-muted">Added</span>
            ) : (
              <span
                className={`${buttonClass({ variant: index === active ? "primary" : "neutral", size: "sm" })} ${
                  adding.includes(option.id) ? "opacity-50" : ""
                }`}
              >
                Add
              </span>
            )}
          </li>
        ))}
      </ul>
      {searching && options && results.length === 0 && (
        <p role="status" className="py-3 text-sm text-muted">
          {`No ${plural} match "${query.trim()}"`}
        </p>
      )}
    </div>
  );
}
