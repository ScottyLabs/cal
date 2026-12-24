// src/__tests__/test-utils.tsx
import { GcalEventsProvider } from "../context/GCalEventsContext";
import { DraftProvider } from "../context/DraftContext";
import { ToastProvider } from "../context/ToastContext";
import { CalendarProvider } from "../context/CalendarContext";
import { ScheduleProvider } from "../context/ScheduleContext";

// The providers of src/app/layout.tsx.
export function Providers({ children }: { children: React.ReactNode }) {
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
