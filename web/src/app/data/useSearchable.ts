import { useMemo } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { toFindableClub } from "../clubs/search";
import { type CourseName, getCourseNames } from "../utils/api/organizations";
import { fetchSearchIndex } from "../utils/api/search";
import { campusNow } from "../utils/clock";
import { titleKey, toFindableEvent, toSession } from "../utils/event";
import { type Findable, toFindable } from "../utils/search";
import { overAt, startOf } from "../utils/session";
import type { ClubListing } from "../utils/types";
import { LIST, useData } from "./useData";

async function loadCourses(): Promise<Findable<CourseName>[]> {
  const courses = await getCourseNames();
  return courses
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((course) => toFindable(course, course.name, [], course.sections));
}

/** Every course by number. Thousands, so only once they are needed. */
export const useCourseNames = (isNeeded = true) =>
  useData(isNeeded ? "all/names" : "", loadCourses, LIST);

/** The words of all clubs and events, which nobody needs who does not search. */
export const useSearchIndex = (isNeeded = true) =>
  useData(isNeeded ? "all/search" : "", fetchSearchIndex, LIST);

/** These clubs with all that they say of themselves, once someone types. Until `isComplete` there can be more that match. */
export function useFindableClubs(clubs: ClubListing[], isNeeded: boolean) {
  const { data, error } = useSearchIndex(isNeeded);
  const findable = useMemo(() => {
    const words = new Map(data?.hosts.map((host) => [host.id, host.words]));
    return clubs.map((club) => toFindableClub(club, words.get(club.id)));
  }, [clubs, data]);
  return { findable, isComplete: !isNeeded || !!data || !!error };
}

/** The events to come, each with its next date, and those that only this person knows of: one they just made, or that only people with the link see. */
export function useFindableEvents(isNeeded = true) {
  const { data, error, retry } = useSearchIndex(isNeeded);
  const { known } = useCalendar();
  const events = useMemo(() => {
    if (!data) return undefined;
    const now = campusNow();
    const all = new Map(
      data.events.map((event) => {
        const session = toSession(event);
        return [titleKey(session), toFindableEvent(session, event.words)] as const;
      }),
    );
    const own = known
      .filter((session) => session.kind === "event" && !session.canceled && overAt(session) > now)
      .sort((a, b) => startOf(a).getTime() - startOf(b).getTime());
    for (const session of own) {
      const key = titleKey(session);
      if (!all.has(key)) all.set(key, toFindableEvent(session));
    }
    return [...all.values()];
  }, [data, known]);
  return { events, failed: !!error, retry };
}
