"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import axios from "axios";
import { useAuth } from "./AuthContext";
import { EventType } from "../app/types/EventType";
import { API_BASE_URL } from "~/app/utils/api/api";
import { useGcalEvents } from "./GCalEventsContext";
import { useToast } from "./ToastContext";
import { CategoryOrg, EventOccurrence } from "~/app/utils/types";

export type ModalView = "details" | "update" | "pre_upload" | "upload" | "uploadLink" | null;
type Tag = { id?: number; name: string };

type ModalData = {
  savedEventDetails?: EventType;
  eventInfo?: EventType;
  selectedTags?: Tag[];
  selectedCategory?: CategoryOrg;
};

export type PopoverPosition = {
  x: number;
  y: number;
  anchorRect: DOMRect;
} | null;

export type SavedOccurrence = EventOccurrence & { org: string };

type EventStateContextType = {
  selectedEvent: number | null;
  setSelectedEvent: (id: number | null) => void;
  modalView: ModalView;
  setModalView: (view: ModalView) => void;
  modalData: ModalData;
  setModalData: (data: ModalData) => void;
  savedEventIds: Set<number>;
  savedOccurrences: SavedOccurrence[];
  savedStatus: "loading" | "loaded" | "failed";
  loadSaved: () => Promise<void>;
  toggleAdded: (event: EventType) => Promise<void>;
  setAdded: (event: EventType, added: boolean) => Promise<void>;
  popoverPosition: PopoverPosition;
  setPopoverPosition: (position: PopoverPosition) => void;
};

export const EventStateContext = createContext<EventStateContextType | null>(null);

export const EventStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isSignedIn } = useAuth();
  const { isGoogleConnected } = useGcalEvents();
  const toast = useToast();
  const [selectedEvent, setSelectedEvent] = useState<number | null>(null);
  const [modalView, setModalView] = useState<ModalView>(null);
  const [modalData, setModalData] = useState<ModalData>({});
  const [savedEventIds, setSavedEventIds] = useState(new Set<number>());
  // May still hold events that were just removed: savedEventIds decides.
  const [savedOccurrences, setSavedOccurrences] = useState<SavedOccurrence[]>([]);
  const [popoverPosition, setPopoverPosition] = useState<PopoverPosition>(null);
  const [savedStatus, setSavedStatus] = useState<"loading" | "loaded" | "failed">("loading");
  // The last request for each event, so that an undo reaches the server after what it undoes.
  const requests = useRef(new Map<number, Promise<void>>());

  const loadSaved = useCallback(async () => {
    setSavedStatus("loading");
    try {
      const [ids, occurrences] = await Promise.all([
        axios.get<number[]>(`${API_BASE_URL}/events/user_saved_events`),
        axios.get<SavedOccurrence[]>(`${API_BASE_URL}/events/user_saved_event_occurrences`),
      ]);
      setSavedEventIds(new Set(ids.data));
      setSavedOccurrences(occurrences.data);
      setSavedStatus("loaded");
    } catch (err) {
      console.error("Error loading saved events", err);
      setSavedStatus("failed");
    }
  }, []);

  useEffect(() => {
    if (isSignedIn) void loadSaved();
  }, [isSignedIn, loadSaved]);

  const showAdded = (eventId: number, added: boolean) =>
    setSavedEventIds((prev) => {
      const next = new Set(prev);
      if (added) next.add(eventId);
      else next.delete(eventId);
      return next;
    });

  const save = async (event: EventType, added: boolean) => {
    try {
      if (added) {
        const { data } = await axios.post<{ occurrences: SavedOccurrence[] }>(
          `${API_BASE_URL}/events/user_saved_events`,
          { event_id: event.id },
          { withCredentials: true },
        );
        setSavedOccurrences((prev) => [
          ...prev.filter((occurrence) => occurrence.event_id !== event.id),
          ...data.occurrences,
        ]);
      } else {
        await axios.delete(`${API_BASE_URL}/events/user_saved_events/${event.id}`, {
          withCredentials: true,
        });
      }
    } catch (err) {
      console.error("Error adding or removing the event", err);
      showAdded(event.id, !added);
      toast({ message: `Could not ${added ? "add" : "remove"} ${event.title}` });
      return;
    }

    if (!isGoogleConnected) return;
    try {
      if (added) {
        await axios.post(
          `${API_BASE_URL}/google/calendar/events/add`,
          {
            local_event_id: event.id,
            title: event.title,
            start: event.start_datetime,
            end: event.end_datetime,
            location: event.location,
            description: event.description,
          },
          { withCredentials: true },
        );
      } else {
        await axios.delete(`${API_BASE_URL}/google/calendar/events/${event.id}`, {
          withCredentials: true,
        });
      }
    } catch (err) {
      console.error("Error syncing with Google Calendar:", err);
      toast({ message: "Could not update Google Calendar" });
    }
  };

  const setAdded = (event: EventType, added: boolean) => {
    showAdded(event.id, added);
    const earlier = requests.current.get(event.id) ?? Promise.resolve();
    const request = earlier.then(() => save(event, added));
    requests.current.set(event.id, request);
    return request;
  };

  const toggleAdded = (event: EventType) => setAdded(event, !savedEventIds.has(event.id));

  return (
    <EventStateContext.Provider
      value={{
        selectedEvent,
        setSelectedEvent,
        modalView,
        setModalView,
        modalData,
        setModalData,
        savedEventIds,
        savedOccurrences,
        savedStatus,
        loadSaved,
        toggleAdded,
        setAdded,
        popoverPosition,
        setPopoverPosition,
      }}
    >
      {children}
    </EventStateContext.Provider>
  );
};

export const useEventState = () => {
  const context = useContext(EventStateContext);
  if (!context) {
    throw new Error("useEventState must be used within a EventStateContext.Provider");
  }

  const openDetails = (
    event_id: number,
    savedEventDetails?: EventType,
    position?: PopoverPosition,
  ) => {
    context.setSelectedEvent(event_id);
    context.setModalData({ savedEventDetails: savedEventDetails });
    context.setPopoverPosition(position ?? null);
    context.setModalView("details");
  };
  const openUpdate = (eventInfo: EventType, selectedTags: Tag[]) => {
    // context.setSelectedEvent(event_id);// no need since always routed from the details modal

    context.setModalData({ eventInfo: eventInfo, selectedTags: selectedTags });
    context.setModalView("update");
  };
  const openPreUpload = () => {
    context.setSelectedEvent(null);
    context.setModalData({});
    context.setModalView("pre_upload");
  };
  const openUploadLink = (selectedCategory?: CategoryOrg) => {
    // context.setSelectedEvent(null); // no need since always routed from pre-upload
    context.setModalData({ selectedCategory: selectedCategory });
    // need to add modalData
    context.setModalView("uploadLink");
  };
  const openUpload = (selectedCategory: CategoryOrg) => {
    // context.setSelectedEvent(null); // no need since always routed from pre-upload
    context.setModalData({ selectedCategory: selectedCategory });
    context.setModalView("upload");
  };

  const closeModal = () => {
    context.setSelectedEvent(null);
    context.setModalView(null);
    context.setPopoverPosition(null);
  };

  return {
    selectedEvent: context.selectedEvent,
    modalView: context.modalView,
    modalData: context.modalData,
    savedEventIds: context.savedEventIds,
    savedOccurrences: context.savedOccurrences,
    savedStatus: context.savedStatus,
    loadSaved: context.loadSaved,
    toggleAdded: context.toggleAdded,
    setAdded: context.setAdded,
    popoverPosition: context.popoverPosition,
    openDetails,
    openUpdate,
    openPreUpload,
    openUpload,
    openUploadLink,
    closeModal,
  };
};
