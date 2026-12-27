import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { useIsMobile } from "../../hooks/useIsMobile";
import { fetchPlaces, type FoundPlace } from "../../utils/api/places";
import { MAP } from "../../utils/campusMap";
import { placeOf } from "../../utils/places";
import { LINK } from "../event/Host";
import Icon from "../ui/Icon";
import CampusMap, { INK } from "./CampusMap";

/** Where CMU takes requests for classrooms and for rooms in Cohon, Tepper, Heinz and Mellon Institute, from anyone with an Andrew ID. */
const BOOK_A_ROOM = "https://25live.collegenet.com/pro/cmu#!/home/event/form";

const PAUSE = 120;
const MOST = 5;

const onMap = (building?: string | null) => (building && building in MAP ? building : undefined);

/** ["DH 1212", "Doherty Hall, floor 1"], with the name of a room before its building. */
function namesOf({ code, text, detail, building }: FoundPlace): [string, string] {
  if (!building) return [text, detail];
  const [, room] = code.split("-");
  if (!room) return [code, text];
  const short = `${building} ${room}`;
  const name = text === short ? "" : text.replace(`, ${short}`, "");
  return [short, [name, detail].filter(Boolean).join(", ")];
}

type Answer = { query: string; places: FoundPlace[] };

/** What the API finds for the text, a moment after the last letter. The last answer stays until the next one, and a failure finds nothing. */
function usePlaces(query: string, isAsking: boolean) {
  const [answer, setAnswer] = useState<Answer>();
  useEffect(() => {
    if (!isAsking) {
      setAnswer(undefined);
      return;
    }
    const controller = new AbortController();
    const load = async () => {
      const places = await fetchPlaces(query, controller.signal).catch((error) => {
        if (!controller.signal.aborted) console.error("Failed to find places", error);
        return [];
      });
      if (!controller.signal.aborted) setAnswer({ query, places: places.slice(0, MOST) });
    };
    const timer = setTimeout(() => void load(), PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, isAsking]);
  return isAsking ? answer : undefined;
}

type Props = { value: string; error?: string; onChange: (location: string) => void };

/** Where an event will be: any text, or a room, building or lawn that it finds. */
export default function PlaceField({ value, error, onChange }: Props) {
  const [isTyping, setIsTyping] = useState(false);
  /** The row that the person moved to. Until then it is the first one. */
  const [chosen, setChosen] = useState<number>();
  const query = value.trim();
  const answer = usePlaces(query, isTyping && query !== "");
  const isMobile = useIsMobile();
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  const isOpen = !!answer;
  const places = answer?.places ?? [];
  const active = Math.min(chosen ?? 0, places.length);
  const optionId = (index: number) => `${id}-${index}`;
  const { detail, building } = placeOf(value);

  // Rows without a building on the drawing leave it where it was, with nothing lit. Else the rows would move under the mouse.
  const lit = onMap(places[active] ? places[active].building : building);
  const around = lit ?? places.map((place) => onMap(place.building)).find(Boolean);

  useEffect(() => setChosen(undefined), [answer]);

  // On a phone the keyboard covers the lower half.
  useEffect(() => {
    if (!isOpen) return;
    if (isMobile) box.current?.scrollIntoView({ block: "start" });
    else list.current?.scrollIntoView({ block: "nearest" });
  }, [isOpen, isMobile, places.length]);

  const choose = (index: number) => {
    const place = places[index];
    if (place) onChange(place.text);
    setIsTyping(false);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && query) {
      if (isOpen) setChosen((active + step + places.length + 1) % (places.length + 1));
      else setIsTyping(true);
    } else if (e.key === "Enter" && isTyping && query) {
      // What is on the screen can still be the answer to fewer letters.
      if (chosen !== undefined || answer?.query === query) choose(active);
      else setIsTyping(false);
    } else if (e.key === "Escape" && isOpen) setIsTyping(false);
    else return;
    e.preventDefault();
  };

  const option = (index: number) => ({
    id: optionId(index),
    role: "option",
    "aria-selected": index === active,
    className: `flex cursor-pointer items-baseline gap-3 rounded-control px-2.5 py-[7px] text-muted max-md:min-h-10 max-md:py-2.5 ${
      index === active ? "bg-fill" : ""
    }`,
    onMouseMove: () => setChosen(index),
    onClick: () => choose(index),
  });

  return (
    <div ref={box} className="relative scroll-mt-12">
      <label className="grid grid-cols-[22px_minmax(0,1fr)] items-start">
        <Icon name="pin" className="mt-px text-faint" />
        <input
          ref={input}
          role="combobox"
          aria-label="Location"
          aria-expanded={isOpen}
          aria-controls={isOpen ? `${id}-list` : undefined}
          aria-activedescendant={isOpen ? optionId(active) : undefined}
          aria-autocomplete="list"
          aria-invalid={error ? true : undefined}
          aria-describedby={error && `${id}-error`}
          placeholder="Add a location"
          autoComplete="off"
          className="w-full rounded bg-transparent font-semibold placeholder:text-faint focus-visible:ring-offset-0 max-md:text-16 max-md:leading-[18px]"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsTyping(true);
            setChosen(undefined);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setIsTyping(false)}
        />
      </label>
      <div className="pl-[22px]">
        {error && (
          <p id={`${id}-error`} className="text-now">
            {error}
          </p>
        )}
        {!isTyping && detail && <p className="mt-0.5 text-muted">{detail}</p>}
        {!query && (
          <p className="mt-1.5 flex gap-4">
            <button
              type="button"
              className={`${LINK} max-md:h-9`}
              onClick={(e) => {
                onChange("Online");
                // The button is gone then. A tap does not need the keyboard of the phone.
                if (e.detail === 0) input.current?.focus();
              }}
            >
              Online
            </button>
            <a
              href={BOOK_A_ROOM}
              target="_blank"
              rel="noopener noreferrer"
              className={`${LINK} max-md:h-9`}
            >
              Book a room on 25Live
            </a>
          </p>
        )}
      </div>
      {isOpen && (
        <div
          ref={list}
          role="presentation"
          className="absolute -inset-x-2 top-7 z-10 scroll-my-4 overflow-hidden rounded-sheet bg-raised shadow-float"
          // Keeps the focus, and the phone's keyboard, in the field.
          onMouseDown={(e) => e.preventDefault()}
        >
          {around && (
            <CampusMap
              lit={lit ? { [lit]: INK } : undefined}
              around={around}
              size={[336, 132]}
              withCodes
              className="block w-full bg-fill"
            />
          )}
          <ul id={`${id}-list`} role="listbox" aria-label="Matching locations" className="p-1.5">
            {places.map((place, index) => {
              const [short, long] = namesOf(place);
              return (
                <li key={place.code} {...option(index)}>
                  <span className="num min-w-[76px] flex-shrink-0 text-17 text-ink">{short}</span>
                  <span className="min-w-0 truncate">{long}</span>
                </li>
              );
            })}
            {places.length > 0 && <li role="presentation" className="my-1 h-px bg-line" />}
            <li {...option(places.length)}>
              <span className="min-w-0 truncate">{`Use "${query}"`}</span>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
