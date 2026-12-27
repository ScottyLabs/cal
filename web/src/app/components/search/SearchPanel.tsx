"use client";

import {
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useOpen } from "../../hooks/useOpen";
import { useResource } from "../../hooks/useResource";
import { search } from "../../utils/api/search";
import { fetchPlans, type OpenPlan } from "../../utils/api/plans";
import { leave } from "../../utils/leaving";
import HostMark, { CourseNumber } from "../host/HostMark";
import OpenLink from "../OpenLink";
import Icon from "../ui/Icon";
import { LoadError } from "../ui/States";
import {
  closeOptions,
  findOption,
  foundOptions,
  type Option,
  ownOptions,
  pageOf,
  withPlans,
} from "./options";

const none = () => Promise.resolve<OpenPlan[]>([]);

export const LABEL = "Search courses, clubs and events";

/** The search box and what it finds. Until something is typed, the person's own courses and clubs, and what they still have to find a time for. */
export default function SearchPanel({ onClose }: { onClose: () => void }) {
  const { isSignedIn } = useAuth();
  const { courses, clubs } = useSchedule();
  const [term, setTerm] = useState("");
  const [attempt, setAttempt] = useState(0);
  // The last answer, and the term it is for. It stays up while the next one loads.
  const [found, setFound] = useState<{ term: string; options: Option[] } | null>(null);
  const [failedTerm, setFailedTerm] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  // Enter was pressed before the answer came, with or without the command key.
  const pending = useRef<{ wide: boolean } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { show } = useOpen();
  const id = useId();

  const query = term.trim();
  const { data: plans } = useResource(isSignedIn ? fetchPlans : none, "");
  const own = useMemo(() => ownOptions(courses, clubs, plans ?? []), [courses, clubs, plans]);
  const options = useMemo(
    () =>
      found
        ? [
            ...(isSignedIn ? findOption(found.term) : []),
            ...withPlans(found.options, plans ?? [], found.term),
          ]
        : own,
    [found, plans, own, isSignedIn],
  );
  const isAnswered = query === (found?.term ?? "");
  const failed = query !== "" && failedTerm === query;
  const optionId = (index: number) => `${id}-${index}`;

  const choose = (option: Option, wide: boolean) => {
    onClose();
    if ("to" in option && !wide) show(option.to);
    else leave(() => router.push(pageOf(option)));
  };

  useEffect(() => {
    setFailedTerm(null);
    if (!query) {
      setFound(null);
      setActive(0);
      return;
    }
    const controller = new AbortController();
    const load = async () => {
      try {
        const results = await search(query, controller.signal);
        let options = foundOptions(results);
        if (options.length === 0) options = await closeOptions(query);
        if (controller.signal.aborted) return;
        setFound({ term: query, options });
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
    if (pending.current && found?.term === query && options[0]) {
      choose(options[0], pending.current.wide);
    }
    pending.current = null;
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only when results arrive
  }, [found]);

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
      if (!isAnswered) pending.current = { wide };
      else if (option) choose(option, wide);
    } else if (options.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      move((active + step + options.length) % options.length);
    }
  };

  return (
    <>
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
        }}
        onKeyDown={onKeyDown}
        className="block h-14 w-full border-b border-line bg-transparent px-5 text-17 text-ink placeholder:text-faint focus-visible:ring-0 focus-visible:ring-offset-0 max-md:text-16"
      />
      {failed ? (
        <div className="px-5 py-2">
          <LoadError onRetry={() => setAttempt(attempt + 1)}>Couldn't load results.</LoadError>
        </div>
      ) : (
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label={found ? "Results" : "Your courses and clubs"}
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
              return (
                <Link key={option.path} href={option.path} {...line}>
                  <Icon name="clock" className="mx-1 text-faint" />
                  <span className="min-w-0 truncate font-medium">{title}</span>
                  {end}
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
                  {to.kind === "event" && <span className="sr-only">, {host.name}</span>}
                </span>
                {end}
              </OpenLink>
            );
          })}
        </div>
      )}
      {!failed && found && options.length === 0 && (
        <p role="status" className="px-5 py-5 text-muted">
          No results
        </p>
      )}
    </>
  );
}
