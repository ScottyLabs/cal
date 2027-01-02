"use client";

import { useDeferredValue } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import AddClub from "@components/AddClub";
import Filters from "@components/list/Filters";
import ListPage from "@components/list/ListPage";
import ListSection from "@components/list/ListSection";
import { COLUMNS } from "@components/list/LongList";
import { LoadError, Skeleton } from "@components/ui/States";
import { useClubs } from "../hooks/useClubs";
import { useRemembered } from "../hooks/useRemembered";
import ClubList from "./ClubList";
import { type Kind, KIND_OPTIONS } from "./search";

/** Every club, or those of a kind or a search. */
export default function ClubsPage() {
  const { clubs, failed, retry } = useClubs();
  const { loading, currentScheduleId } = useSchedule();
  const [term, setTerm] = useRemembered("clubs.term", "");
  const [kind, setKind] = useRemembered<Kind>("clubs.kind", "");
  // Typing stays fast while the list follows.
  const shown = { term: useDeferredValue(term), kind: useDeferredValue(kind) };
  const view = `clubs/${shown.kind}/${shown.term.trim()}`;

  return (
    <ListPage
      title="Clubs"
      search={{ label: "Search clubs", placeholder: "Search clubs", term, onChange: setTerm }}
      filters={<Filters label="Category" options={KIND_OPTIONS} value={kind} onChange={setKind} />}
      action={<AddClub term={shown.term.trim()} className="max-md:hidden" />}
      view={view}
      hasTimes
    >
      {failed && (
        <ListSection className="pt-3">
          <LoadError onRetry={retry}>Couldn't load clubs.</LoadError>
        </ListSection>
      )}
      {!failed && (!clubs || loading) && <Loading />}
      {clubs && !loading && (
        <ClubList key={currentScheduleId} clubs={clubs} {...shown} view={view} />
      )}
    </ListPage>
  );
}

function Loading() {
  return (
    <ListSection title="Meeting this week">
      <div aria-busy className={COLUMNS}>
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="flex gap-3.5 border-t border-line py-[15px]">
            <Skeleton className="h-[54px] w-[54px] flex-shrink-0 !rounded-logo" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-3" />
              <Skeleton className="h-3" />
            </div>
          </div>
        ))}
      </div>
    </ListSection>
  );
}
