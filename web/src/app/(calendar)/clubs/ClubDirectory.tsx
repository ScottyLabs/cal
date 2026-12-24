"use client";

import { memo, useDeferredValue, useMemo, useRef, useState } from "react";
import Link from "next/link";
import FollowButton from "@components/FollowButton";
import HostRow from "@components/HostRow";
import Pane, { ListSection } from "@components/Pane";
import { buttonClass } from "@components/ui/Button";
import { SearchInput } from "@components/ui/Field";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useSchedule } from "~/context/ScheduleContext";
import { useClubs } from "../../hooks/useClubs";
import { useRemembered } from "../../hooks/useRemembered";
import { nextDate } from "../../utils/meetings";
import type { ClubListing } from "../../utils/types";
import { findClubs, KIND_NAMES, toSearchable } from "./search";

const ClubRow = memo(function ClubRow({ club }: { club: ClubListing }) {
  return (
    <li className="relative flex items-start gap-3 py-2.5">
      <div className="min-w-0 flex-1 break-words text-[13px] leading-5 text-muted">
        {/* Without prefetch, scrolling past hundreds of clubs would ask for the page of each. */}
        <Link
          href={`/clubs/${club.id}`}
          prefetch={false}
          className="block text-[15px] font-medium leading-snug text-ink underline-offset-2 after:absolute after:inset-0 hover:underline"
        >
          {club.name}
        </Link>
        {club.about && <p className="mt-0.5 line-clamp-2 text-ink">{club.about}</p>}
        {club.next && <p className="mt-0.5">{nextDate(club.next)}</p>}
      </div>
      <div className="relative">
        <FollowButton orgId={club.id} name={club.name} />
      </div>
    </li>
  );
});

function Following({ clubs }: { clubs: ClubListing[] }) {
  const { clubs: hosts } = useSchedule();
  const listed = useMemo(() => new Map(clubs.map((club) => [club.id, club])), [clubs]);
  if (hosts.length === 0) return null;

  return (
    <ListSection title="Following">
      {hosts.map(({ org_id, name }) => {
        // Campus groups can be followed too, but the list only has clubs.
        const club = listed.get(org_id);
        return (
          <HostRow key={org_id} orgId={org_id} name={name} href={`/clubs/${org_id}`}>
            {club && (club.next ? nextDate(club.next) : "Nothing scheduled")}
          </HostRow>
        );
      })}
    </ListSection>
  );
}

type ClubsProps = { clubs: ClubListing[]; term: string; kind: string };

const Clubs = memo(function Clubs({ clubs, term, kind }: ClubsProps) {
  const { followed } = useSchedule();
  // A club that is followed here keeps its place, so that the list does not move under the pointer.
  const [followedBefore] = useState(followed);
  const searchable = useMemo(() => clubs.map(toSearchable), [clubs]);

  if (term.trim() || kind) {
    const found = findClubs(searchable, term, kind);
    if (found.length === 0) return <Empty>No clubs found.</Empty>;
    return (
      <ul>
        {found.map((club) => (
          <ClubRow key={club.id} club={club} />
        ))}
      </ul>
    );
  }
  return (
    <>
      <Following clubs={clubs} />
      <ListSection title="All clubs">
        {clubs
          .filter((club) => !followedBefore.has(club.id))
          .map((club) => (
            <ClubRow key={club.id} club={club} />
          ))}
      </ListSection>
    </>
  );
});

/** The clubs the person follows, then every other club, or the ones that match a search. */
export default function ClubDirectory() {
  const { clubs, failed, retry } = useClubs();
  const { loading } = useSchedule();
  const [term, setTerm] = useRemembered("clubs.term", "");
  const [kind, setKind] = useRemembered("clubs.kind", "");
  // Typing stays fast while the list follows.
  const shown = { term: useDeferredValue(term), kind: useDeferredValue(kind) };
  const top = useRef<HTMLDivElement>(null);
  const isLoading = !clubs || loading;

  return (
    <Pane
      title="Clubs"
      header={
        <div className="flex flex-wrap gap-2">
          <SearchInput
            label="Search clubs"
            placeholder="Search clubs"
            className="min-w-36 flex-1"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              top.current?.scrollIntoView();
            }}
          />
          <select
            aria-label="Kind of club"
            className={`${buttonClass()} w-32 max-md:h-11 max-md:text-base`}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              top.current?.scrollIntoView();
            }}
          >
            <option value="">Any kind</option>
            {KIND_NAMES.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </div>
      }
    >
      <div ref={top}>
        {failed && <LoadError onRetry={retry}>Could not load clubs.</LoadError>}
        {!failed && isLoading && (
          <div aria-busy className="space-y-5 pt-2">
            {[0, 1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-10 w-4/5" />
            ))}
          </div>
        )}
        {!isLoading && <Clubs clubs={clubs} {...shown} />}
      </div>
    </Pane>
  );
}
