"use client";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import HostEventButton from "@components/HostEventButton";
import ListPage from "@components/list/ListPage";
import ListSection from "@components/list/ListSection";
import { buttonClass } from "@components/ui/Button";
import { Empty } from "@components/ui/States";
import { useHasPanel, useIsMobile } from "../hooks/useIsMobile";
import { useKnowsWhenFree } from "../hooks/useKnowsWhenFree";
import { useOpen } from "../hooks/useOpen";
import { useResource } from "../hooks/useResource";
import { useRemembered } from "../hooks/useRemembered";
import { fetchAcademicDates } from "../utils/api/academicDates";
import { dayKey } from "../utils/days";
import { campusNow } from "../utils/clock";
import { isMapView } from "../utils/open";
import { useSetup } from "../utils/setup";
import AskForCourses from "./AskForCourses";
import { ALL, type Filter } from "./days";
import EventDays from "./EventDays";
import EventFilters from "./EventFilters";
import MapView from "./MapView";
import SignInLine from "./SignInLine";
import ViewChoice from "./ViewChoice";
import YourDay from "./YourDay";

/** From here on there is room for a list beside the map. */
const ROOM = 1000;

/** Everything happening on campus: day by day from today, or on a map at a time. */
export default function EventsPage() {
  const { open } = useOpen();
  const [term, setTerm] = useRemembered("events.term", "");
  const [filter, setFilter] = useRemembered<Filter>("events.filter", ALL);
  const { courses, clubs, loading, failed } = useSchedule();
  const knowsWhenFree = useKnowsWhenFree();
  const { isSignedIn } = useAuth();
  // Typing stays fast while the list follows.
  const shown = { term: useDeferredValue(term), filter: useDeferredValue(filter) };
  const { whose = "", what = "" } = shown.filter;
  const none = { courses: courses.length === 0, clubs: clubs.length === 0 };
  const isEmpty = !loading && !failed && whose in none && none[whose as keyof typeof none];

  const isMap = isMapView("/events", useSearchParams());
  // Empty until the browser says what day it is, which the server does not know.
  const { day } = useCalendar();
  const [aside, setAside] = useState<HTMLElement | null>(null);
  const [top, setTop] = useState<string>();
  const { step } = useSetup();
  const hasPanel = useHasPanel();
  const isNarrow = useIsMobile(ROOM);
  const isBeside = isMap ? !isNarrow : hasPanel;
  const isAsked = whose === "fits" && !loading && !failed && !knowsWhenFree;
  const hasDay = isSignedIn && !isAsked;
  // Without a day of theirs to show, the list gets the room. What is open takes its place, or lies over it.
  const hasAside = isBeside && (isMap || hasDay) && !(hasPanel && (open || step));
  const isPhone = useIsMobile();

  const nothing = isAsked ? (
    <AskForCourses />
  ) : (
    isEmpty && (
      <Empty
        action={
          <Link href={`/${whose}`} className={buttonClass({ variant: "primary" })}>
            {`Browse ${whose}`}
          </Link>
        }
      >
        {`Follow ${whose} to see their ${whose === "courses" ? "office hours" : "events"} here.`}
      </Empty>
    )
  );
  const { data: dates } = useResource(fetchAcademicDates, "");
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
        daysOff={daysOff}
        onAll={() => setFilter(ALL)}
        onReach={hasAside ? setTop : undefined}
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
        filters={<EventFilters filter={filter} onChange={setFilter} />}
        view={isMap ? "events/map" : ["events", whose, what, shown.term.trim()].join("/")}
        hasTimes
        isFull={isMap}
      >
        {isMap
          ? day && <MapView {...shown} isBeside={isBeside} aside={aside} nothing={nothing} />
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
