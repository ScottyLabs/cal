"use client";

import type { ReactNode } from "react";
import { CalendarProvider } from "~/context/CalendarContext";
import { DraftProvider } from "~/context/DraftContext";
import { GcalEventsProvider } from "~/context/GCalEventsContext";
import { ScheduleProvider } from "~/context/ScheduleContext";
import { ToastProvider } from "~/context/ToastContext";

/** What the pages of the app share. The front page has none of it. */
export default function Providers({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <GcalEventsProvider>
        <ScheduleProvider>
          <CalendarProvider>
            <DraftProvider>{children}</DraftProvider>
          </CalendarProvider>
        </ScheduleProvider>
      </GcalEventsProvider>
    </ToastProvider>
  );
}
