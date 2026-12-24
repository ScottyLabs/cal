"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import TwoColumnLayout from "@components/TwoColumnLayout";
import Calendar from "@components/Calendar";
import SearchResultsSidebar from "@components/SearchResultSidebar";
import ProfileSidebar from "@components/ProfileSidebar";
import MobileSidebarDrawer from "@components/MobileSidebarDrawer";
import { useCalendarEvents } from "../hooks/useCalendarEvents";
import { useIsMobile } from "../hooks/useIsMobile";
import { useEventState } from "~/context/EventStateContext";
import type { EventType } from "../types/EventType";
import { toOccurrence } from "../utils/event";
import ClubDirectory from "./ClubDirectory";
import { useExploreFilters } from "./useExploreFilters";

export default function ExplorePage() {
  const params = useSearchParams();
  const search = useExploreFilters(params.get("q"));
  const { savedEventIds } = useEventState();
  const [pointedAt, setPointedAt] = useState<EventType | null>(null);
  const [opened, setOpened] = useState<EventType | null>(null);
  const showsClubs = params.get("view") === "clubs";
  const shown = showsClubs ? null : (pointedAt ?? opened);
  const preview = useMemo(
    () => (shown && !savedEventIds.has(shown.id) ? [toOccurrence(shown)] : undefined),
    [shown, savedEventIds],
  );
  const calendarEvents = useCalendarEvents(preview);
  const isMobile = useIsMobile();

  const list = showsClubs ? (
    <ClubDirectory search={search} />
  ) : (
    <SearchResultsSidebar search={search} onPreview={setPointedAt} onOpen={setOpened} />
  );
  const calendarView = <Calendar events={calendarEvents} date={opened?.start_datetime} />;

  return (
    <>
      {isMobile && (
        <MobileSidebarDrawer>
          <ProfileSidebar />
        </MobileSidebarDrawer>
      )}

      {isMobile ? list : <TwoColumnLayout leftContent={list} rightContent={calendarView} />}
    </>
  );
}
