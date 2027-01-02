"use client";

import { type ReactNode, useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import HostEventButton from "@components/HostEventButton";
import ListPage from "@components/list/ListPage";
import ListSection from "@components/list/ListSection";
import { buttonClass } from "@components/ui/Button";
import { Empty, LoadError } from "@components/ui/States";
import { useHasPanel, useIsMobile } from "../hooks/useIsMobile";
import { useWhenFree } from "../hooks/useWhenFree";
import { useOpen } from "../hooks/useOpen";

import { useRemembered } from "../hooks/useRemembered";
import { useAcademicDates } from "../data/useAcademicDates";
import { useFindableEvents } from "../data/useSearchable";
import { dayKey } from "../utils/days";
import { campusNow } from "../utils/clock";
import { titleKey } from "../utils/event";
import { isMapView } from "../utils/open";
import { search } from "../utils/search";
import { useSetup } from "../utils/setup";
import AskForCourses from "./AskForCourses";
import { ALL, type Filter } from "./days";
import DaysRow from "./DaysRow";
import EventDays from "./EventDays";
import EventFilters from "./EventFilters";
import MapView from "./MapView";
import SignInLine from "./SignInLine";
import ViewChoice from "./ViewChoice";
import YourDay from "./YourDay";

/** From here on there is room for a list beside the map. */
const ROOM = 1000;

/** To that day in the list, or to the next one that has something. */
function goToDay(day: string) {
  const days = [...document.querySelectorAll<HTMLElement>("[data-day]")];
  const section = days.find(({ dataset }) => dataset.day! >= day) ?? days.at(-1);
  section?.scrollIntoView({ block: "start" });
}

/** Everything happening on campus: day by day from today, or a day on a map. */
export default function EventsPage() {
  const { open } = useOpen();
  const [term, setTerm] = useRemembered("events.term", "");
  const [filter, setFilter] = useRemembered<Filter>("events.filter", ALL);
  const { courses, clubs, loading, failed } = useSchedule();
  const whenFree = useWhenFree();
  const { isSignedIn } = useAuth();
  // Typing stays fast while the list follows.
  const shown = { term: useDeferredValue(term), filter: useDeferredValue(filter) };
  const isSearching = !!shown.term.trim();
  const searchable = useFindableEvents(isSearching);
  const matching = useMemo(() => {
    if (!isSearching) return undefined;
    return searchable.events ? new Set(search(searchable.events, shown.term).map(titleKey)) : null;
  }, [isSearching, searchable.events, shown.term]);
  const { whose = "", what = "" } = shown.filter;
  const none = { courses: courses.length === 0, clubs: clubs.length === 0 };
  const isEmpty = !loading && !failed && whose in none && none[whose as keyof typeof none];

  const isMap = isMapView("/events", useSearchParams());
  // Empty until the browser says what day it is, which the server does not know.
  const { day } = useCalendar();
  const [aside, setAside] = useState<HTMLElement | null>(null);
  const [above, setAbove] = useState<HTMLElement | null>(null);
  const [top, setTop] = useState<string>();
  const { step } = useSetup();
  const hasPanel = useHasPanel();
  const isNarrow = useIsMobile(ROOM);
  const isBeside = isMap ? !isNarrow : hasPanel;
  const isAsked = whose === "fits" && !loading && !failed && whenFree === "nothing";
  const hasDay = isSignedIn && !isAsked;
  // Without a day of theirs to show, the list gets the room. What is open takes its place, or lies over it.
  const hasAside = isBeside && (isMap || hasDay) && !(hasPanel && (open || step));
  const isPhone = useIsMobile();

  let nothing: ReactNode;
  if (matching === null && searchable.failed) {
    nothing = <LoadError onRetry={searchable.retry}>Couldn't load events.</LoadError>;
  } else if (isAsked) nothing = <AskForCourses />;
  else if (isEmpty) {
    nothing = (
      <Empty
        action={
          <Link href={`/${whose}`} className={buttonClass({ variant: "primary" })}>
            {`Browse ${whose}`}
          </Link>
        }
      >
        {`Follow ${whose} to see their ${whose === "courses" ? "office hours" : "events"} here.`}
      </Empty>
    );
  }
  const { data: dates } = useAcademicDates();
  const daysOff = useMemo(
    () => new Map(dates?.filter(({ is_off }) => is_off).map(({ day, name }) => [day, name])),
    [dates],
  );
  const list = nothing ? (
    <ListSection>{nothing}</ListSection>
  ) : (
    <>
      {!isSignedIn && <SignInLine className="px-[22px] py-3.5 max-md:px-[18px]" />}
      <EventDays
        {...shown}
        matching={matching}
        daysOff={daysOff}
        onAll={() => setFilter(ALL)}
        onReach={setTop}
      />
    </>
  );

  return (
    <div className="flex h-full">
      <ListPage
        title="Events"
        views={<ViewChoice />}
        search={{
          label: "Search events",
          placeholder: isPhone ? "Search" : "Search events",
          term,
          onChange: setTerm,
        }}
        action={<HostEventButton />}
        filters={
          <>
            <EventFilters filter={filter} onChange={setFilter} />
            <div ref={setAbove}>
              {!isMap && day && !nothing && (
                <DaysRow day={top ?? dayKey(campusNow())} onDay={goToDay} />
              )}
            </div>
          </>
        }
        view={isMap ? "events/map" : ["events", whose, what, shown.term.trim()].join("/")}
        hasTimes={!isMap}
        isFull={isMap}
      >
        {isMap
          ? day && (
              <MapView
                {...shown}
                matching={matching}
                isBeside={isBeside}
                aside={aside}
                above={above}
                nothing={nothing}
              />
            )
          : list}
      </ListPage>
      {hasAside && (
        <aside
          key={isMap ? "map" : "list"}
          ref={setAside}
          className="relative no-scrollbar w-[361px] flex-shrink-0 overflow-y-auto border-l border-line px-5 pb-7 pt-[17px] [@media(max-width:1180px)]:w-[321px]"
        >
          {!isMap && day && <YourDay day={top ?? dayKey(campusNow())} />}
        </aside>
      )}
    </div>
  );
}
