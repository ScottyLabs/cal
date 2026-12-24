"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useIsMobile } from "../hooks/useIsMobile";
import { useSetupStep } from "../utils/setup";
import Calendar from "./calendar/Calendar";
import TwoColumnLayout from "./TwoColumnLayout";

/** The calendar, beside whichever pane is open. Phones have room for one of them, and start with the calendar. */
export default function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const isSettingUp = useSetupStep() !== null;

  if (isMobile) return pathname === "/" && !isSettingUp ? <Calendar /> : children;
  return (
    // The server cannot know the width, so a phone gets this first.
    <div className="h-full max-md:hidden">
      <TwoColumnLayout leftContent={children} rightContent={<Calendar />} />
    </div>
  );
}
