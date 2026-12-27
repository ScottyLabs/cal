"use client";

import { useDeferredValue, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import Filters from "@components/list/Filters";
import ListPage from "@components/list/ListPage";
import ListSection from "@components/list/ListSection";
import Button, { buttonClass } from "@components/ui/Button";
import { Empty } from "@components/ui/States";
import { useHasPanel } from "../hooks/useIsMobile";
import { useOpen } from "../hooks/useOpen";
import { useRemembered } from "../hooks/useRemembered";
import { isMapView } from "../utils/open";
import { useSetup } from "../utils/setup";
import { type Filter, FILTERS, KIND_FILTERS } from "./days";
import EventDays from "./EventDays";
import MapView from "./MapView";
import ViewChoice from "./ViewChoice";

/** Everything happening on campus: day by day from today, or on a map at a time. */
export default function EventsPage() {
  const { open, show } = useOpen();
  const [term, setTerm] = useRemembered("events.term", "");
  const [filter, setFilter] = useRemembered<Filter>("events.filter", "");
  const { courses, clubs, loading, failed } = useSchedule();
  const { isSignedIn, signIn } = useAuth();
  // Typing stays fast while the list follows.
  const shown = { term: useDeferredValue(term), filter: useDeferredValue(filter) };
  const none = { courses: courses.length === 0, clubs: clubs.length === 0 };
  const isEmpty =
    !loading && !failed && shown.filter in none && none[shown.filter as keyof typeof none];

  const isMap = isMapView("/events", useSearchParams());
  // Empty until the browser says what day it is, which the server does not know.
  const { day } = useCalendar();
  const [aside, setAside] = useState<HTMLElement | null>(null);
  // What is open takes the place of what is on.
  const { step } = useSetup();
  const hasPanel = useHasPanel();
  const hasAside = hasPanel && isMap && !open && !step;

  const nothing = isEmpty && (
    <Empty
      action={
        <Link href={`/${shown.filter}`} className={buttonClass({ variant: "primary" })}>
          {`Browse ${shown.filter}`}
        </Link>
      }
    >
      {`Follow ${shown.filter} to see their ${shown.filter === "courses" ? "office hours" : "events"} here.`}
    </Empty>
  );
  const list = nothing ? (
    <ListSection>{nothing}</ListSection>
  ) : (
    <EventDays {...shown} onAll={() => setFilter("")} />
  );

  return (
    <div className="flex h-full">
      <ListPage
        title="Events"
        views={<ViewChoice />}
        search={{ label: "Search events", placeholder: "Search events", term, onChange: setTerm }}
        action={
          // On a phone this is on the calendar.
          <Button
            variant="primary"
            size="sm"
            className="ml-2 max-md:hidden"
            onClick={() => (isSignedIn ? show({ kind: "draft" }) : signIn("/?open=draft"))}
          >
            Host an event
          </Button>
        }
        filters={
          <Filters
            label="Filter events"
            options={(isSignedIn ? FILTERS : KIND_FILTERS) as Record<Filter, string>}
            value={filter}
            onChange={setFilter}
          />
        }
        view={isMap ? "events/map" : `events/${shown.filter}/${shown.term.trim()}`}
        hasTimes
        isFull={isMap}
      >
        {isMap ? day && <MapView {...shown} aside={aside} nothing={nothing} /> : list}
      </ListPage>
      {hasAside && (
        <aside
          ref={setAside}
          className="relative no-scrollbar w-[361px] flex-shrink-0 overflow-y-auto border-l border-line px-5 pb-7 pt-[17px] [@media(max-width:1180px)]:w-[321px]"
        />
      )}
    </div>
  );
}
