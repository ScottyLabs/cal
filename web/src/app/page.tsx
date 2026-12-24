"use client";

import { useState } from "react";
import Calendar from "@components/Calendar";
import MobileSidebarDrawer from "@components/MobileSidebarDrawer";
import ProfileSidebar from "@components/ProfileSidebar";
import Setup, { type SetupView } from "@components/Setup";
import TwoColumnLayout from "@components/TwoColumnLayout";
import { useCalendarEvents } from "./hooks/useCalendarEvents";
import { useIsMobile } from "./hooks/useIsMobile";
import { useSetupStep } from "./utils/setup";

export default function Home() {
  const isMobile = useIsMobile();
  const step = useSetupStep();
  const [view, setView] = useState<SetupView>({});
  const calendar = <Calendar events={useCalendarEvents(view.preview)} date={view.date} />;
  const setup = step && <Setup step={step} view={view} onView={setView} />;

  if (isMobile) {
    return (
      <>
        <MobileSidebarDrawer>
          <ProfileSidebar />
        </MobileSidebarDrawer>
        {setup ?? calendar}
      </>
    );
  }
  return (
    // The server cannot know the width, so a phone gets this first.
    <div className="h-full max-md:hidden">
      <TwoColumnLayout leftContent={setup ?? <ProfileSidebar />} rightContent={calendar} />
    </div>
  );
}
