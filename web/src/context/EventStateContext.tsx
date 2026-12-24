"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { EventType } from "../app/types/EventType";
import type { CategoryOrg, TagType } from "~/app/utils/types";

/** The dialog that is open for people who run a club. */
type Dialog =
  | { view: "update"; event: EventType; tags: TagType[] }
  | { view: "pre_upload" }
  | { view: "upload"; category?: CategoryOrg }
  | { view: "uploadLink"; category?: CategoryOrg };

const EventStateContext = createContext<{
  dialog: Dialog | null;
  setDialog: (dialog: Dialog | null) => void;
} | null>(null);

export function EventStateProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  return (
    <EventStateContext.Provider value={{ dialog, setDialog }}>
      {children}
    </EventStateContext.Provider>
  );
}

export function useEventState() {
  const context = useContext(EventStateContext);
  if (!context) throw new Error("useEventState must be used within an EventStateProvider");
  const { dialog, setDialog } = context;
  return {
    dialog,
    openUpdate: (event: EventType, tags: TagType[]) => setDialog({ view: "update", event, tags }),
    openPreUpload: () => setDialog({ view: "pre_upload" }),
    openUpload: (category?: CategoryOrg) => setDialog({ view: "upload", category }),
    openUploadLink: (category?: CategoryOrg) => setDialog({ view: "uploadLink", category }),
    closeModal: () => setDialog(null),
  };
}
