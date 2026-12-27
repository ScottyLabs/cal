"use client";

import { useDeferredValue } from "react";
import Link from "next/link";
import { useAuth } from "~/context/AuthContext";
import { useSchedule } from "~/context/ScheduleContext";
import Filters from "@components/list/Filters";
import ListPage from "@components/list/ListPage";
import ListSection from "@components/list/ListSection";
import Button, { buttonClass } from "@components/ui/Button";
import { Empty } from "@components/ui/States";
import { useOpen } from "../hooks/useOpen";
import { useRemembered } from "../hooks/useRemembered";
import { type Filter, FILTERS, KIND_FILTERS } from "./days";
import EventDays from "./EventDays";

/** Everything happening on campus, day by day from today. */
export default function EventsPage() {
  const { show } = useOpen();
  const [term, setTerm] = useRemembered("events.term", "");
  const [filter, setFilter] = useRemembered<Filter>("events.filter", "");
  const { courses, clubs, loading, failed } = useSchedule();
  const { isSignedIn, signIn } = useAuth();
  // Typing stays fast while the list follows.
  const shown = { term: useDeferredValue(term), filter: useDeferredValue(filter) };
  const none = { courses: courses.length === 0, clubs: clubs.length === 0 };
  const isEmpty =
    !loading && !failed && shown.filter in none && none[shown.filter as keyof typeof none];

  return (
    <ListPage
      title="Events"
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
      view={`events/${shown.filter}/${shown.term.trim()}`}
    >
      {isEmpty ? (
        <ListSection>
          <Empty
            action={
              <Link href={`/${shown.filter}`} className={buttonClass({ variant: "primary" })}>
                {`Browse ${shown.filter}`}
              </Link>
            }
          >
            {`Follow ${shown.filter} to see their ${shown.filter === "courses" ? "office hours" : "events"} here.`}
          </Empty>
        </ListSection>
      ) : (
        <EventDays {...shown} />
      )}
    </ListPage>
  );
}
