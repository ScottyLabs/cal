"use client";

import Link from "next/link";
import FollowButton from "@components/FollowButton";
import HostRow from "@components/HostRow";
import Pane, { ListSection } from "@components/Pane";
import { SearchInput } from "@components/ui/Field";
import { Empty, LoadError, Skeleton } from "@components/ui/States";
import { useSchedule } from "~/context/ScheduleContext";
import { useClubs } from "../../hooks/useClubs";
import { useRemembered } from "../../hooks/useRemembered";
import { formatTimeRange } from "../../utils/dateService";
import type { ClubListing } from "../../utils/types";

// Case, accents and punctuation do not matter: "mens" finds "Men's".
const searchable = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

const nextDate = ({ next }: ClubListing) =>
  next
    ? `Next: ${formatTimeRange(next.start_datetime, next.start_datetime, next.event_timezone, next.is_all_day)}`
    : "Nothing scheduled";

/** The clubs the person follows, then every other club. */
export default function ClubDirectory() {
  const { clubs, failed, retry } = useClubs();
  const { followed } = useSchedule();
  const [term, setTerm] = useRemembered("clubs.term", "");
  const wanted = searchable(term);
  const found = (clubs ?? []).filter((club) =>
    [club.name, ...club.topics].some((text) => searchable(text).includes(wanted)),
  );
  const yours = found.filter((club) => followed.has(club.id));
  const others = found.filter((club) => !followed.has(club.id));

  return (
    <Pane
      title="Clubs"
      header={
        <SearchInput
          label="Search clubs"
          placeholder="Search clubs"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      }
    >
      {failed && <LoadError onRetry={retry}>Could not load clubs.</LoadError>}
      {!failed && !clubs && (
        <div aria-busy className="space-y-5 pt-2">
          {[0, 1, 2, 3, 4].map((row) => (
            <Skeleton key={row} className="h-10 w-4/5" />
          ))}
        </div>
      )}
      {yours.length > 0 && (
        <ListSection title="Following">
          {yours.map((club) => (
            <HostRow key={club.id} orgId={club.id} name={club.name} href={`/clubs/${club.id}`}>
              {nextDate(club)}
            </HostRow>
          ))}
        </ListSection>
      )}
      {others.length > 0 && (
        <ListSection title="All clubs">
          {others.map((club) => (
            <li key={club.id} className="flex items-start gap-3 py-2.5">
              <div className="min-w-0 flex-1 break-words text-[13px] leading-5 text-muted">
                <Link
                  href={`/clubs/${club.id}`}
                  className="block text-[15px] font-medium leading-snug text-ink underline-offset-2 hover:underline"
                >
                  {club.name}
                </Link>
                {nextDate(club)}
              </div>
              <FollowButton orgId={club.id} name={club.name} />
            </li>
          ))}
        </ListSection>
      )}
      {clubs && found.length === 0 && <Empty>No clubs found.</Empty>}
    </Pane>
  );
}
