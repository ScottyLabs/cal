"use client";

import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSchedule } from "~/context/ScheduleContext";
import { useOpen } from "../../hooks/useOpen";
import { search } from "../../utils/api/search";
import { pathOf } from "../../utils/open";
import HostMark from "../host/HostMark";
import OpenLink from "../OpenLink";
import { LoadError } from "../ui/States";
import { foundOptions, type Option, ownOptions } from "./options";

export const LABEL = "Search courses, clubs and events";

/** The search box and what it finds. Until something is typed, the person's own courses and clubs. */
export default function SearchPanel({ onClose }: { onClose: () => void }) {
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
  const own = useMemo(() => ownOptions(courses, clubs), [courses, clubs]);
  const options = found?.options ?? own;
  const isAnswered = query === (found?.term ?? "");
  const failed = query !== "" && failedTerm === query;
  const optionId = (index: number) => `${id}-${index}`;

  const choose = ({ to }: Option, wide: boolean) => {
    onClose();
    if (wide) router.push(pathOf(to)!);
    else show(to);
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
        if (controller.signal.aborted) return;
        setFound({ term: query, options: foundOptions(results) });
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
      <div className="flex flex-shrink-0 items-center pr-2">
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
            pending.current = null;
            setTerm(e.target.value);
          }}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent px-5 text-[18px] text-ink placeholder:text-faint focus-visible:ring-0 focus-visible:ring-offset-0 max-md:px-[18px] max-md:text-base"
        />
        <button type="button" onClick={onClose} className="h-11 px-2.5 text-muted md:hidden">
          Cancel
        </button>
      </div>
      {failed ? (
        <div className="border-t border-line px-5 py-2 max-md:px-[18px]">
          <LoadError onRetry={() => setAttempt(attempt + 1)}>Could not search.</LoadError>
        </div>
      ) : (
        <div
          ref={list}
          id={`${id}-list`}
          role="listbox"
          aria-label={found ? "Results" : "Your courses and clubs"}
          className="min-h-0 overflow-y-auto border-t border-line p-1.5 empty:hidden"
        >
          {options.map((option, index) => (
            <OpenLink
              key={`${option.to.kind} ${pathOf(option.to)}`}
              to={option.to}
              id={optionId(index)}
              role="option"
              tabIndex={-1}
              aria-selected={index === active}
              onMouseMove={() => setActive(index)}
              onClick={(e) => {
                // The page then opens in a new tab, and the search stays for the next one.
                if (!e.metaKey && !e.ctrlKey) onClose();
              }}
              className="flex min-h-10 items-center gap-3 rounded-[7px] px-3.5 py-1.5 aria-selected:bg-fill-strong max-md:min-h-12 max-md:px-3"
            >
              <HostMark {...option.host} size={24} />
              <span className="min-w-0 flex-1 md:flex md:items-baseline md:gap-2">
                <span className="block truncate font-semibold">{option.title}</span>
                {option.detail && (
                  <span className="block min-w-0 truncate text-faint md:flex-1">
                    {option.detail}
                  </span>
                )}
              </span>
              <span className="flex-shrink-0 text-faint">{option.note}</span>
            </OpenLink>
          ))}
        </div>
      )}
      {!failed && found?.options.length === 0 && (
        <p role="status" className="border-t border-line px-5 py-3.5 text-muted max-md:px-[18px]">
          No courses, clubs or coming events match &quot;{found.term}&quot;
        </p>
      )}
    </>
  );
}
