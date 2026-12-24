// src/__tests__/test-utils.tsx
import { GcalEventsProvider } from "../context/GCalEventsContext";
import { EventStateProvider } from "../context/EventStateContext";
import { ToastProvider } from "../context/ToastContext";
import { CalendarProvider } from "../context/CalendarContext";
import { ScheduleProvider } from "../context/ScheduleContext";

// The providers of src/app/layout.tsx.
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <GcalEventsProvider>
        <EventStateProvider>
          <ScheduleProvider>
            <CalendarProvider>{children}</CalendarProvider>
          </ScheduleProvider>
        </EventStateProvider>
      </GcalEventsProvider>
    </ToastProvider>
  );
}
