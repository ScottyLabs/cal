import { type MouseEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useCalendar, useSessions } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { Arrows, CONTROL } from "@components/calendar/CalendarBar";
import { RowsLoading } from "@components/calendar/DayPanel";
import { useSwipe } from "@components/calendar/useSwipe";
import CampusMap, { INK } from "@components/place/CampusMap";
import { CAMPUS } from "@components/place/drawing";
import { Empty, LoadError } from "@components/ui/States";
import { useHasPanel } from "../hooks/useIsMobile";
import { useNewDay, useNow } from "../hooks/useNow";
import { useOpen } from "../hooks/useOpen";
import { formatLongDay, formatStart } from "../utils/calendarUtils";
import { addDays, dayKey, fromKey, timeOn } from "../utils/days";
import { INKS } from "../utils/orgColors";
import { keyOf } from "../utils/session";
import DayBars from "./DayBars";
import { DAYS, eventsOf, type Filter, listed } from "./days";
import {
  allDayOn,
  barsOf,
  byBuilding,
  counted,
  firstOf,
  fromAddress,
  inksOf,
  isOn,
  type Moment,
  openingAt,
  placedOn,
  ranked,
  withMoment,
  within,
} from "./onCampus";
import PlaceList from "./PlaceList";

/** In pixels: how large the code of a building is, and of one that is lit at most. */
const CODE = [11, 27] as const;
const MAP =
  "absolute inset-0 h-full w-full [&_path[style]]:cursor-pointer [&_path]:transition-[fill,opacity] [&_path]:duration-150 [&_text]:pointer-events-none";
/** Browsers allow only so many changes of the address in a row. */
const SETTLED = 300;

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

/** The days that the list loads together with this one. */
function partOf(day: string, today: Date) {
  const away = Math.round((fromKey(day).getTime() - fromKey(dayKey(today)).getTime()) / 86_400_000);
  const first = Math.floor(away / DAYS) * DAYS;
  return [dayKey(addDays(today, first)), dayKey(addDays(today, first + DAYS))] as const;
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
  filter: Filter;
  /** Beside the page, for the list. Without one it is below the map. */
  aside: HTMLElement | null;
  /** In place of the events, for a filter that has none yet. */
  nothing?: ReactNode;
};

/** Campus at any time: what is on lights up its building. */
export default function MapView({ term, filter, aside, nothing }: Props) {
  const { followed } = useSchedule();
  const { pointed, selected } = useCalendar();
  const { open, close } = useOpen();
  const { resolvedTheme } = useTheme();
  const hasPanel = useHasPanel();
  const now = useNow();
  const params = useSearchParams();
  // Until the person moves it, the time is now.
  const [chosen, setChosen] = useState(() => fromAddress(params));
  useNewDay((today) => setChosen((prev) => (prev && prev.day < today ? undefined : prev)));
  const [only, setOnly] = useState<string>();
  const [stage, scale] = useScale();
  const list = useRef<HTMLDivElement>(null);
  useMomentInAddress(chosen);

  const [start, end] = partOf(chosen?.day ?? dayKey(now), now);
  const { sessions, loading, failed, retry } = useSessions(start, end, { isPublic: true });
  const events = useMemo(
    () => listed(sessions, { term, filter, followed }),
    [sessions, term, filter, followed],
  );
  const { day, minutes: wanted } = useMemo(
    () => chosen ?? openingAt(events, now),
    [chosen, events, now],
  );

  const { first, buildings, inks } = useMemo(() => {
    // The hours and the inks are those of the whole day, so a search or a filter does not change them.
    const all = placedOn(listed(sessions, { term: "", filter: "", followed }), day);
    const codes = ranked(all);
    const colors = INKS[resolvedTheme === "dark" ? "dark" : "light"];
    return { first: firstOf(all), buildings: codes, inks: inksOf(codes, colors) };
  }, [sessions, followed, day, resolvedTheme]);
  const placed = useMemo(() => placedOn(events, day), [events, day]);
  const bars = useMemo(() => barsOf(placed, first), [placed, first]);
  const allDay = useMemo(() => allDayOn(events, day), [events, day]);

  const minutes = within(wanted, first);
  const moment = { day, minutes };
  const time = formatStart(timeOn(fromKey(day), minutes));
  const isNow = placed.filter(isOn(minutes));
  const shown = only ? isNow.filter(({ building }) => building === only) : isNow;
  const lit = Object.fromEntries(
    isNow.flatMap(({ building }) => (building ? [[building, inks.get(building) ?? INK]] : [])),
  );
  // What is open stands out as long as it is on.
  const keys = new Set([
    ...pointed,
    ...(selected && pointed.length === 0 ? [keyOf(selected)] : []),
  ]);
  const outstanding =
    isNow.find(({ session, building }) => building && keys.has(keyOf(session)))?.building ?? only;

  useEffect(() => {
    if (!only) return;
    const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.current?.scrollIntoView({ block: "start", behavior: isStill ? "auto" : "smooth" });
  }, [only]);

  const move = (to: number) => setChosen({ day, minutes: to });
  const step = (way: 1 | -1) => setChosen({ day: dayKey(addDays(fromKey(day), way)), minutes });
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
  else if (loading) {
    instead = (
      <div className="mt-4">
        <RowsLoading />
      </div>
    );
  } else if (shown.length === 0) {
    const match = term.trim() && ` match "${term.trim()}"`;
    instead = (
      <Empty>{`No ${eventsOf(filter)}${only ? ` in ${only}` : ""} at ${time}${match}`}</Empty>
    );
  }

  const places = (
    <div ref={list} className="scroll-mt-[120px]">
      <PlaceList
        time={time}
        groups={byBuilding(shown, buildings)}
        inks={inks}
        allDay={nothing ? [] : allDay}
        isToday={day === dayKey(now)}
        filter={filter}
        only={only}
        onAll={() => setOnly(undefined)}
      >
        {instead}
      </PlaceList>
    </div>
  );

  const [clock, half] = time.split(" ");
  return (
    <>
      <div
        className={`relative flex flex-shrink-0 touch-pan-y flex-col pt-[60px] max-md:pt-[66px] ${hasPanel ? "min-h-[440px] flex-1" : ""}`}
        {...swipe}
      >
        <p className="pointer-events-none absolute left-[22px] top-[18px] max-md:left-[18px] max-md:top-3.5">
          <span className="num block text-[clamp(60px,6.1vw,88px)] leading-[0.8] tracking-tighter compressed">
            {clock!.includes(":") ? clock : `${clock}:00`}
          </span>
          <span className="mt-3 block text-15 text-muted max-md:mt-2">
            {half}, {formatLongDay(fromKey(day))}
          </span>
        </p>
        <div className="absolute right-3 top-3.5 flex items-center max-md:right-2 max-md:top-2">
          {chosen && (
            <button
              type="button"
              className={`${CONTROL} max-md:h-10`}
              onClick={() => setChosen(undefined)}
            >
              Now
            </button>
          )}
          <Arrows view="day" onStep={step} />
        </div>
        <div
          ref={stage}
          // Screen readers and the keyboard have the same in the list.
          role="presentation"
          className={`relative w-full ${hasPanel ? "min-h-0 flex-1" : "aspect-[634/560] max-h-[calc(100dvh-330px)] min-h-[280px]"}`}
          onClick={onTap}
        >
          <CampusMap
            lit={lit}
            withCodes
            codeSize={[CODE[0] * scale, CODE[1] * scale]}
            chosen={outstanding}
            className={MAP}
          />
        </div>
      </div>
      <div
        // Below the map the list is on the same page, and the bars stay in reach under it.
        className={`flex-shrink-0 px-[22px] pb-3 max-md:px-[18px] max-md:pb-1.5 ${hasPanel ? "pt-1" : "sticky bottom-0 z-[5] order-last border-t border-line bg-surface pt-2"}`}
      >
        <DayBars
          moment={moment}
          first={first}
          bars={bars}
          count={counted(isNow.length)}
          onMove={move}
        />
      </div>
      {hasPanel ? (
        aside && createPortal(places, aside)
      ) : (
        <div className="border-t border-line px-[22px] pb-7 pt-[17px] max-md:px-[18px]">
          {places}
        </div>
      )}
    </>
  );
}
