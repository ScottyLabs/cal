"use client";

import Link from "next/link";
import { useClubs } from "../hooks/useClubs";
import { useRemembered } from "../hooks/useRemembered";
import { formatTimeRange } from "../utils/dateService";
import type { ClubListing } from "../utils/types";
import ScheduleButton from "@components/ScheduleButton";
import Button from "@components/ui/Button";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import ExplorePane, { ListSection } from "./ExplorePane";
import FilterSelect from "./FilterSelect";
import type { ExploreFilters } from "./useExploreFilters";

// Case, accents and punctuation do not matter: "mens" finds "Men's".
const searchable = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

function ClubRow({ club }: { club: ClubListing }) {
  const { next, last } = club;
  return (
    <li className="flex items-start gap-3 py-3">
      <div className="min-w-0 flex-1 break-words text-[13px] leading-5 text-muted">
        <Link
          href={`/orgs/${club.id}`}
          className="mb-0.5 block text-base font-medium leading-snug text-ink underline-offset-2 hover:underline"
        >
          {club.name}
        </Link>
        {club.topics.length > 0 && <p>{club.topics.join(", ")}</p>}
        {next && (
          <p>
            Next:{" "}
            {formatTimeRange(
              next.start_datetime,
              next.start_datetime,
              next.event_timezone,
              next.is_all_day,
            )}
          </p>
        )}
        {!next && last && (
          <p>
            Last event{" "}
            {formatTimeRange(last.start_datetime, last.start_datetime, last.event_timezone, true)}
          </p>
        )}
      </div>
      <ScheduleButton orgId={club.id} compactFor={club.name} />
    </li>
  );
}

/** Explore's clubs. */
export default function ClubDirectory({ search }: { search: ExploreFilters }) {
  const { clubs, failed, retry } = useClubs();
  const [topic, setTopic] = useRemembered("explore.topic", "");
  const topics = [...new Set(clubs?.flatMap((club) => club.topics))].sort();

  const wanted = searchable(search.term);
  const found = (clubs ?? []).filter(
    (club) =>
      (!topic || club.topics.includes(topic)) &&
      [club.name, ...club.topics].some((text) => searchable(text).includes(wanted)),
  );
  const active = found.filter((club) => club.next);
  const quiet = found.filter((club) => !club.next);

  return (
    <ExplorePane
      view="clubs"
      term={search.term}
      onTermChange={search.setTerm}
      filter={
        topics.length > 0 && (
          <FilterSelect label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">Any topic</option>
            {topics.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </FilterSelect>
        )
      }
    >
      {failed && <LoadError onRetry={retry}>Could not load clubs.</LoadError>}
      {!failed && !clubs && (
        <div aria-busy className="divide-y divide-line pt-4">
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="space-y-2 py-4">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-3.5 w-1/2" />
            </div>
          ))}
        </div>
      )}
      {active.length > 0 && (
        <ListSection title="Coming up">
          {active.map((club) => (
            <ClubRow key={club.id} club={club} />
          ))}
        </ListSection>
      )}
      {quiet.length > 0 && (
        <ListSection title="Nothing scheduled yet">
          {quiet.map((club) => (
            <ClubRow key={club.id} club={club} />
          ))}
        </ListSection>
      )}
      {clubs && found.length === 0 && (
        <Empty
          action={
            <Button
              onClick={() => {
                search.setTerm("");
                setTopic("");
              }}
            >
              Show all clubs
            </Button>
          }
        >
          No clubs found.
        </Empty>
      )}
    </ExplorePane>
  );
}
