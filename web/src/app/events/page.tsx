"use client";

import { useDeferredValue } from "react";
import Filters from "@components/list/Filters";
import ListPage from "@components/list/ListPage";
import Button from "@components/ui/Button";
import { useOpen } from "../hooks/useOpen";
import { useRemembered } from "../hooks/useRemembered";
import { type Filter, FILTERS } from "./days";
import EventDays from "./EventDays";

/** Everything happening on campus, day by day from today. */
export default function EventsPage() {
  const { show } = useOpen();
  const [term, setTerm] = useRemembered("events.term", "");
  const [filter, setFilter] = useRemembered<Filter>("events.filter", "");
  // Typing stays fast while the list follows.
  const shown = { term: useDeferredValue(term), filter: useDeferredValue(filter) };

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
          onClick={() => show({ kind: "draft" })}
        >
          Host an event
        </Button>
      }
      filters={
        <Filters label="Filter events" options={FILTERS} value={filter} onChange={setFilter} />
      }
      view={`events/${shown.filter}/${shown.term.trim()}`}
    >
      <EventDays {...shown} />
    </ListPage>
  );
}
