import { useMemo, useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import ListSection from "@components/list/ListSection";
import LongList from "@components/list/LongList";
import AddClub from "@components/AddClub";
import { Empty } from "@components/ui/States";
import { useOpen } from "../hooks/useOpen";
import { isThisWeek } from "../utils/days";
import { startsAt } from "../utils/meetings";
import { useFindableClubs } from "../data/useSearchable";
import type { ClubListing } from "../utils/types";
import ClubRow from "./ClubRow";
import { findClubs, type Kind } from "./search";

const isMeeting = ({ next }: ClubListing) => !!next && isThisWeek(startsAt(next));

type Props = { clubs: ClubListing[]; term: string; kind: Kind; view: string };

/** The clubs that meet this week, then the others. In each, those the person follows come first. */
export default function ClubList({ clubs, term, kind, view }: Props) {
  const { clubs: followed } = useSchedule();
  const { open } = useOpen();
  // A club that is followed here keeps its place, so that the list does not move under the pointer.
  const [own] = useState(followed);

  const all = useMemo(() => {
    const listed = new Set(clubs.map(({ id }) => id));
    // Campus groups can be followed too, but the directory only has clubs.
    const groups = own
      .filter(({ org_id }) => !listed.has(org_id))
      .map(({ org_id, name, logo }) => ({
        id: org_id,
        name,
        logo,
        tags: [],
        about: null,
        managed: false,
        next: null,
      }));
    return [...groups, ...clubs];
  }, [clubs, own]);
  const { findable, isComplete } = useFindableClubs(all, !!term.trim());

  const [meeting, others] = useMemo(() => {
    const ownIds = new Set(own.map(({ org_id }) => org_id));
    const found = findClubs(findable, term, kind);
    const ownFirst = (list: ClubListing[]) => [
      ...list.filter(({ id }) => ownIds.has(id)),
      ...list.filter(({ id }) => !ownIds.has(id)),
    ];
    // Of a search the best match comes first.
    const inOrder = term.trim() ? (list: ClubListing[]) => list : ownFirst;
    return [inOrder(found.filter(isMeeting)), inOrder(found.filter((club) => !isMeeting(club)))];
  }, [findable, own, term, kind]);

  const row = (club: ClubListing) => (
    <ClubRow key={club.id} club={club} isOpen={open?.kind === "club" && open.id === club.id} />
  );
  return (
    <>
      {meeting.length > 0 && (
        <ListSection title="Meeting this week" className="pb-3">
          <LongList view={`${view}/meeting`} items={meeting}>
            {row}
          </LongList>
        </ListSection>
      )}
      {others.length > 0 && (
        <ListSection title={meeting.length > 0 ? "More clubs" : "Clubs"} className="pb-10">
          <LongList view={view} items={others}>
            {row}
          </LongList>
        </ListSection>
      )}
      {isComplete && meeting.length + others.length === 0 && (
        <ListSection className="pt-3">
          <Empty>
            {term.trim() ? `No clubs match "${term.trim()}"` : "No clubs in this category"}
          </Empty>
        </ListSection>
      )}
      {/* Where there is no room for it beside the search. */}
      {isComplete && (term.trim() || others.length > 0) && (
        <div className="px-1.5 pb-8 md:hidden">
          <AddClub term={term.trim()} />
        </div>
      )}
    </>
  );
}
