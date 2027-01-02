import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { RowsLoading } from "@components/calendar/DayPanel";
import { weekday } from "@components/calendar/DayNumber";
import { useSwipe } from "@components/calendar/useSwipe";
import CampusMap, { INK } from "@components/place/CampusMap";
import { CAMPUS, isNight } from "@components/place/drawing";
import Button from "@components/ui/Button";
import CampusTime from "@components/ui/CampusTime";
import { LoadError, Skeleton } from "@components/ui/States";
import { useNewDay, useNow } from "../hooks/useNow";
import { useOpen } from "../hooks/useOpen";
import { dayName, formatLongDay, formatStart } from "../utils/calendarUtils";
import { addDays, dayKey, fromKey, minutesOn, timeOn } from "../utils/days";
import { INKS } from "../utils/orgColors";
import { keyOf } from "../utils/session";
import DayBars from "./DayBars";
import DaysRow from "./DaysRow";
import { ALL, type Filter, listed, partOf } from "./days";
import {
  allDayOn,
  barsOf,
  counted,
  firstOf,
  inksOf,
  fromAddress,
  isOn,
  litOf,
  type Moment,
  placedOn,
  ranked,
  withMoment,
  within,
} from "./onCampus";
import MapList from "./MapList";
import { usePointed } from "../hooks/usePointed";

/** In pixels: how large the code of a building is, and of one that is lit at most. */
const CODE = [11, 27] as const;
const MAP =
  "absolute inset-0 h-full w-full [&_path[style]]:cursor-pointer [&_path]:transition-[fill,stroke,opacity] [&_path]:duration-150 [&_text]:pointer-events-none";
/** Browsers allow only so many changes of the address in a row. */
const SETTLED = 300;
const NOON = 12 * 60;

/** Keeps the moment in the address, so that a reload and a link come back to it. Now is not in it. */
function useMomentInAddress(moment: Moment | undefined) {
  const params = useSearchParams();
  useEffect(() => {
    const timer = setTimeout(() => {
      const url = withMoment(window.location.href, moment);
      if (url.href !== window.location.href) {
        window.history.replaceState(window.history.state, "", url);
      }
    }, SETTLED);
    return () => clearTimeout(timer);
  }, [moment, params]);
}

/** How many units of the drawing a pixel is. */
function useScale() {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (!width || !height) return;
      const units = Math.max(CAMPUS.width / width, CAMPUS.height / height);
      setScale(Math.round(units * 20) / 20);
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return [ref, scale] as const;
}

type Props = {
  term: string;
  matching?: Set<string> | null;
  filter: Filter;
  /** There is room for the list beside the map, and else it is below. */
  isBeside: boolean;
  /** Where the list goes then, unless something is open in its place. */
  aside: HTMLElement | null;
  /** Where the row of days goes, above the map. */
  above: HTMLElement | null;
  /** In place of the events, for a filter that has none yet. */
  nothing?: ReactNode;
};

/** Campus on a day: where something is on has its light on, and where it begins later a paler one, with the time. Or at any time of it. */
export default function MapView({
  term,
  matching,
  filter,
  isBeside,
  aside,
  above,
  nothing,
}: Props) {
  const { followed } = useSchedule();
  const { selected } = useCalendar();
  const pointed = usePointed();
  const { open, close } = useOpen();
  const { resolvedTheme } = useTheme();
  const router = useRouter();
  const now = useNow();
  const params = useSearchParams();
  // Until the person chooses, it is all of today.
  const [chosen, setChosen] = useState(() => fromAddress(params));
  useNewDay((today) => setChosen((prev) => (prev && prev.day < today ? undefined : prev)));
  const [only, setOnly] = useState<string>();
  const [stage, scale] = useScale();
  const list = useRef<HTMLDivElement>(null);
  useMomentInAddress(chosen);

  const [start, end] = partOf(chosen?.day ?? dayKey(now), now);
  const { sessions, loading, failed, retry } = useSessions(start, end, { isPublic: true });
  const events = useMemo(
    () => listed(sessions, { matching: matching ?? undefined, filter, followed }),
    [sessions, matching, filter, followed],
  );
  const { day, minutes: wanted } = chosen ?? { day: dayKey(now) };
  const isToday = day === dayKey(now);
  const passed = isToday ? minutesOn(fromKey(day), now) : undefined;

  // The hours and the inks are those of the whole day, so a search or a filter does not change them.
  const { first, buildings, inks, darkInks } = useMemo(() => {
    const all = placedOn(listed(sessions, { filter: ALL, followed }), day);
    const codes = ranked(all);
    const darkInks = inksOf(codes, INKS.dark);
    const inks = resolvedTheme === "dark" ? darkInks : inksOf(codes, INKS.light);
    return { first: firstOf(all), buildings: codes, inks, darkInks };
  }, [sessions, followed, day, resolvedTheme]);
  const placed = useMemo(() => placedOn(events, day), [events, day]);
  const bars = useMemo(() => barsOf(placed, first, buildings), [placed, first, buildings]);
  const allDay = useMemo(() => allDayOn(events, day), [events, day]);

  const minutes = wanted === undefined ? undefined : within(wanted, first);
  const at = timeOn(fromKey(day), minutes ?? passed ?? NOON);
  // The dark app has no cream paper.
  const isDark = isNight(at) || resolvedTheme === "dark";
  const paper = `transition-colors duration-300 ${isDark ? "campus-night" : "campus-paper"}`;
  // On another day nothing is on yet.
  const moment = minutes ?? passed ?? -Infinity;
  const isOnNow = isOn(moment);
  // At a time what is on then, and else what is not over.
  const isShown = placed.filter((event) =>
    minutes === undefined ? event.end > (passed ?? 0) : isOnNow(event),
  );
  const shown = only ? isShown.filter(({ building }) => building === only) : isShown;
  const inkOf = (building?: string) =>
    building && ((isDark ? darkInks : inks).get(building) ?? INK);
  const { now: onNow, later } = litOf(isShown, moment);
  // As in the week: strong is now, and light is what is still open.
  const light = (ink: string) => `color-mix(in oklab, ${ink} ${isDark ? 45 : 48}%, var(--walls))`;
  const lit = Object.fromEntries([
    ...[...later.keys()].map((building) => [building, light(inkOf(building)!)]),
    ...[...onNow].map((building) => [building, inkOf(building)!]),
  ]);
  const startsAt = (start: number) => formatStart(timeOn(fromKey(day), start));
  const notes = new Map(
    [...later].map(([building, start]) => [building, startsAt(Math.max(0, start))]),
  );

  // What is open stands out as long as it is on.
  const keys = new Set([
    ...pointed,
    ...(selected && pointed.length === 0 ? [keyOf(selected)] : []),
  ]);
  const outstanding =
    isShown.find(({ session, building }) => building && keys.has(keyOf(session)))?.building ?? only;

  useEffect(() => {
    if (!only) return;
    const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.current?.scrollIntoView({ block: "start", behavior: isStill ? "auto" : "smooth" });
  }, [only]);

  const move = (to: number) => setChosen({ day, minutes: to });
  const goTo = (to: string) =>
    setChosen(to === dayKey(now) && minutes === undefined ? undefined : { day: to, minutes });
  // Backwards from today there is nothing to go to.
  const step = (way: 1 | -1) =>
    (way > 0 || day > dayKey(now)) && goTo(dayKey(addDays(fromKey(day), way)));
  const swipe = useSwipe(step);
  const onTap = (e: MouseEvent) => {
    const building = (e.target as Element).closest<SVGElement>("[data-building]")?.dataset.building;
    if (!building || (!lit[building] && building !== only)) return;
    setOnly(building === only ? undefined : building);
    // The list comes back in its place.
    if (open) close();
  };

  let instead: ReactNode;
  if (nothing) instead = nothing;
  else if (failed) instead = <LoadError onRetry={retry}>Couldn't load events.</LoadError>;
  else if (loading || matching === null) {
    instead = <RowsLoading />;
  }

  const time = minutes === undefined ? undefined : formatStart(at);
  const places = (
    <div ref={list} className="scroll-mt-[150px]">
      <MapList
        title={time ?? dayName(fromKey(day), now)}
        events={shown}
        isNow={(event) => isToday && minutes === undefined && isOn(passed!)(event)}
        inkOf={(building) => building && inks.get(building)}
        allDay={nothing ? [] : allDay}
        day={day}
        isToday={isToday}
        filter={filter}
        term={term.trim()}
        only={only}
        onAll={() => setOnly(undefined)}
      >
        {instead}
      </MapList>
    </div>
  );

  const [clock, half] = formatStart(at).split(" ");
  // Another day has no time until someone chooses one.
  const large =
    isToday || time
      ? [clock!.includes(":") ? clock : `${clock}:00`, half]
      : [at.getDate(), weekday(at)];
  return (
    <>
      {above && createPortal(<DaysRow day={day} onDay={goTo} />, above)}
      <div
        className={`relative flex flex-shrink-0 touch-pan-y flex-col overflow-hidden pt-[60px] max-md:pt-[66px] ${paper} ${isBeside ? "min-h-[440px] flex-1" : ""}`}
        {...swipe}
      >
        <p className="pointer-events-none absolute z-[1] left-[22px] top-[18px] max-md:left-[18px] max-md:top-3.5">
          <span className="num block text-[clamp(60px,6.1vw,88px)] leading-[0.8] tracking-tighter compressed">
            {loading && !chosen ? (
              <Skeleton className="h-[0.8em] w-[2em]" />
            ) : (
              <>
                {large[0]}
                <span className="ml-1.5 text-28 tracking-tight"> {large[1]}</span>
              </>
            )}
          </span>
          <span className="mt-3 block text-15 text-muted max-md:mt-2">
            {formatLongDay(fromKey(day))}
          </span>
          <CampusTime className="mt-0.5 block" />
        </p>
        <div className="absolute right-3 top-3.5 z-[1] flex items-center max-md:right-2 max-md:top-2">
          {time && (
            <Button
              variant="quiet"
              size="sm"
              onClick={() => setChosen(isToday ? undefined : { day })}
            >
              Whole day
            </Button>
          )}
          {/* For a television. A phone shows the same as a list. */}
          <Button
            variant="quiet"
            size="sm"
            className="max-md:hidden"
            onClick={() => {
              // An iPhone has none, and a browser can refuse it.
              document.documentElement.requestFullscreen?.().catch(() => undefined);
              router.push("/screen");
            }}
          >
            Full screen
          </Button>
        </div>
        <div
          ref={stage}
          // Screen readers and the keyboard have the same in the list.
          role="presentation"
          className={`relative w-full ${isBeside ? "min-h-0 flex-1" : "aspect-[634/560] max-h-[calc(100dvh-550px)] min-h-[250px]"}`}
          onClick={onTap}
        >
          <CampusMap
            lit={lit}
            notes={notes}
            withCodes
            codeSize={[CODE[0] * scale, CODE[1] * scale]}
            chosen={outstanding}
            at={at}
            className={MAP}
          />
        </div>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="absolute bottom-1 right-[22px] z-[1] text-11 text-faint hover:text-ink max-md:right-[18px]"
        >
          &copy; OpenStreetMap
        </a>
      </div>
      <div
        // Below the map the list is on the same page, and the bars stay in reach under it.
        className={`flex-shrink-0 px-[22px] pb-3 max-md:px-[18px] max-md:pb-1.5 ${isBeside ? `pt-1 ${paper}` : "sticky bottom-0 z-[5] order-last border-t border-line bg-surface pt-2 [@media(max-height:400px)]:static"}`}
      >
        <DayBars
          minutes={minutes}
          now={passed}
          first={first}
          bars={bars}
          inkOf={inkOf}
          count={counted(isShown.length)}
          isWaiting={loading}
          onMove={move}
        />
      </div>
      {isBeside ? (
        aside && createPortal(places, aside)
      ) : (
        <div className="border-t border-line px-[22px] pb-7 pt-[17px] max-md:px-[18px]">
          {places}
        </div>
      )}
    </>
  );
}
