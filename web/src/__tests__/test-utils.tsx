// src/__tests__/test-utils.tsx
import { GcalEventsProvider } from "../context/GCalEventsContext";
import { EventStateProvider } from "../context/EventStateContext";
import { ToastProvider } from "../context/ToastContext";
import { UserProvider } from "../context/UserContext";

// The providers of src/app/layout.tsx.
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <GcalEventsProvider>
        <EventStateProvider>
          <UserProvider>{children}</UserProvider>
        </EventStateProvider>
      </GcalEventsProvider>
    </ToastProvider>
  );
}
