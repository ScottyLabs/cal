"use client";

import TwoColumnLayout from "@components/TwoColumnLayout";
import ProfileSidebar from "./components/ProfileSidebar";
import Calendar from "./components/Calendar";
import MobileSidebarDrawer from "./components/MobileSidebarDrawer";
import { useUser } from "~/context/UserContext";
import { useCalendarEvents } from "./hooks/useCalendarEvents";
import { useIsMobile } from "./hooks/useIsMobile";

function PageSkeleton() {
  return (
    <div className="flex w-screen h-full animate-pulse">
      {/* Sidebar */}
      <div
        style={{ width: 320, minWidth: 320 }}
        className="flex-shrink-0 py-6 px-8 border-r border-gray-200 dark:border-gray-700"
      >
        <div className="flex justify-between items-center mb-4">
          <div className="h-4 w-24 bg-gray-200 dark:bg-gray-700 rounded" />
          <div className="flex gap-1">
            <div className="h-6 w-6 bg-gray-200 dark:bg-gray-700 rounded" />
            <div className="h-6 w-6 bg-gray-200 dark:bg-gray-700 rounded" />
          </div>
        </div>
        {[80, 64, 72].map((w, i) => (
          <div key={i} className="flex items-center gap-3 py-2">
            <div className="w-2 h-2 rounded-full bg-gray-200 dark:bg-gray-700 flex-shrink-0" />
            <div className={`h-4 bg-gray-200 dark:bg-gray-700 rounded`} style={{ width: w }} />
          </div>
        ))}
        <div className="w-full h-px bg-gray-200 dark:bg-gray-700 my-6" />
        <div className="flex justify-between items-center mb-4">
          <div className="h-4 w-20 bg-gray-200 dark:bg-gray-700 rounded" />
          <div className="flex gap-1">
            <div className="h-6 w-6 bg-gray-200 dark:bg-gray-700 rounded" />
            <div className="h-6 w-6 bg-gray-200 dark:bg-gray-700 rounded" />
          </div>
        </div>
        {[88, 60].map((w, i) => (
          <div key={i} className="flex items-center gap-3 py-2">
            <div className="w-2 h-2 rounded-full bg-gray-200 dark:bg-gray-700 flex-shrink-0" />
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded" style={{ width: w }} />
          </div>
        ))}
      </div>

      {/* Divider */}
      <div className="w-px bg-gray-200 dark:bg-gray-700 flex-shrink-0" />

      {/* Calendar */}
      <div className="flex-1 p-8 overflow-hidden">
        {/* Toolbar */}
        <div className="flex justify-between items-center mb-6">
          <div className="flex gap-2">
            <div className="h-9 w-16 bg-gray-200 dark:bg-gray-700 rounded-lg" />
            <div className="h-9 w-20 bg-gray-200 dark:bg-gray-700 rounded-lg" />
          </div>
          <div className="h-5 w-40 bg-gray-200 dark:bg-gray-700 rounded" />
          <div className="h-9 w-44 bg-gray-200 dark:bg-gray-700 rounded-lg" />
        </div>
        {/* Day header row */}
        <div className="grid grid-cols-8 mb-1">
          <div className="h-10" />
          {Array.from({ length: 7 }).map((_, i) => (
            <div
              key={i}
              className="h-10 bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-px"
            >
              <div className="h-3 w-10 bg-gray-200 dark:bg-gray-700 rounded" />
            </div>
          ))}
        </div>
        {/* Time slot rows */}
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="grid grid-cols-8 mb-px">
            <div className="h-10 flex items-start pt-1 pr-2 justify-end">
              <div className="h-2.5 w-8 bg-gray-100 dark:bg-gray-800 rounded" />
            </div>
            {Array.from({ length: 7 }).map((_, j) => (
              <div key={j} className="h-10 border-t border-gray-100 dark:border-gray-800 mx-px" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function MobilePageSkeleton() {
  return (
    <div className="w-full h-full animate-pulse p-4">
      {/* Toolbar */}
      <div className="flex justify-between items-center mb-4">
        <div className="h-8 w-16 bg-gray-200 dark:bg-gray-700 rounded-lg" />
        <div className="h-5 w-32 bg-gray-200 dark:bg-gray-700 rounded" />
        <div className="h-8 w-24 bg-gray-200 dark:bg-gray-700 rounded-lg" />
      </div>
      {/* Day headers */}
      <div className="grid grid-cols-8 mb-1">
        <div className="h-8" />
        {Array.from({ length: 7 }).map((_, i) => (
          <div
            key={i}
            className="h-8 bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-px"
          >
            <div className="h-2.5 w-6 bg-gray-200 dark:bg-gray-700 rounded" />
          </div>
        ))}
      </div>
      {/* Slots */}
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="grid grid-cols-8 mb-px">
          <div className="h-10 flex items-start pt-1 pr-1 justify-end">
            <div className="h-2.5 w-6 bg-gray-100 dark:bg-gray-800 rounded" />
          </div>
          {Array.from({ length: 7 }).map((_, j) => (
            <div key={j} className="h-10 border-t border-gray-100 dark:border-gray-800 mx-px" />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Profile page with personalized calendar view
 */
export default function Home() {
  const calendarEvents = useCalendarEvents();
  const {
    courses,
    clubs,
    loading,
    currentScheduleId,
    visibleCategories,
    toggleCategoryVisibility,
  } = useUser();
  const isMobile = useIsMobile();

  const handleEventToggle = (categoryId: number, _isVisible: boolean) => {
    toggleCategoryVisibility(categoryId);
  };

  if (loading) {
    return isMobile ? <MobilePageSkeleton /> : <PageSkeleton />;
  }

  const sidebarContent = (
    <ProfileSidebar
      courses={courses}
      clubs={clubs}
      onCategoryToggle={handleEventToggle}
      currentScheduleId={currentScheduleId ? Number(currentScheduleId) : undefined}
      visibleCategories={visibleCategories}
    />
  );

  return (
    <>
      {isMobile && <MobileSidebarDrawer>{sidebarContent}</MobileSidebarDrawer>}

      <div className="flex h-full">
        {isMobile ? (
          // Mobile: Only show calendar, sidebar is in drawer
          <div className="w-full">
            <Calendar events={calendarEvents} />
          </div>
        ) : (
          // Desktop: Show two-column layout
          <TwoColumnLayout
            leftContent={sidebarContent}
            rightContent={<Calendar events={calendarEvents} />}
          />
        )}
      </div>
    </>
  );
}
