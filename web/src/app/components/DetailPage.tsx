"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useUser } from "~/context/UserContext";
import type { SavedOccurrence } from "~/context/EventStateContext";
import { useCalendarEvents } from "../hooks/useCalendarEvents";
import { useIsMobile } from "../hooks/useIsMobile";
import Calendar from "./Calendar";
import MobileSidebarDrawer from "./MobileSidebarDrawer";
import ProfileSidebar from "./ProfileSidebar";
import TwoColumnLayout from "./TwoColumnLayout";

type DetailPageProps = {
  children: ReactNode;
  /** Events to show faded on the calendar. */
  preview?: SavedOccurrence[];
  /** The calendar opens at this date. */
  date?: string;
};

/** An org or course beside the user's week. */
export default function DetailPage({ children, preview, date }: DetailPageProps) {
  const isMobile = useIsMobile();
  const pathname = usePathname();
  const calendarEvents = useCalendarEvents(preview);
  const { courses, clubs, currentScheduleId, visibleCategories, toggleCategoryVisibility } =
    useUser();
  const content = <div className="px-8 py-6 dark:text-gray-200">{children}</div>;

  if (isMobile) {
    return (
      <>
        <MobileSidebarDrawer key={pathname}>
          <ProfileSidebar
            courses={courses}
            clubs={clubs}
            onCategoryToggle={toggleCategoryVisibility}
            currentScheduleId={currentScheduleId ? Number(currentScheduleId) : undefined}
            visibleCategories={visibleCategories}
          />
        </MobileSidebarDrawer>
        {content}
      </>
    );
  }
  return (
    <TwoColumnLayout
      leftContent={content}
      rightContent={<Calendar events={calendarEvents} date={date} />}
    />
  );
}
