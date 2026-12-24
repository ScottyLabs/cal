"use client";

import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import type { Session } from "~/app/utils/session";

type GcalEventsContextType = {
  /** Of the person's own calendars, never of the CMUCal one. */
  gcalEvents: Session[];
  setGcalEvents: Dispatch<SetStateAction<Session[]>>;
  isGoogleConnected: boolean;
  setIsGoogleConnected: Dispatch<SetStateAction<boolean>>;
};

const GcalEventsContext = createContext<GcalEventsContextType | undefined>(undefined);

export const GcalEventsProvider = ({ children }: { children: ReactNode }) => {
  const [gcalEvents, setGcalEvents] = useState<Session[]>([]);
  const [isGoogleConnected, setIsGoogleConnected] = useState(false);

  return (
    <GcalEventsContext.Provider
      value={{ gcalEvents, setGcalEvents, isGoogleConnected, setIsGoogleConnected }}
    >
      {children}
    </GcalEventsContext.Provider>
  );
};

export const useGcalEvents = () => {
  const context = useContext(GcalEventsContext);
  if (!context) throw new Error("useGcalEvents must be used within a GcalEventsProvider");
  return context;
};
