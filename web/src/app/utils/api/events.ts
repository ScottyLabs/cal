import { api, apiGet, apiPost, apiPatch, apiDelete } from "./api";
import type { CanceledPage } from "../types";
import { EventPayloadType, CreateEventResponse, ClassPage, EventPage, GuestList } from "../types";
import { EventType } from "../../types/EventType";
import type { ListedEvent } from "../event";
import type { Flyer } from "../flyer";
import { paperOf } from "../poster";

export const fetchEvent = (eventId: number) => apiGet<EventType>(`/events/${eventId}`);

/** About its next date, or the one on `day` (YYYY-MM-DD). A 404 when the event or that date is gone. */
export const fetchEventPage = (eventId: number, day?: string) =>
  apiGet<EventPage | ClassPage | CanceledPage>(`/events/${eventId}/page`, { params: { day } });

/** Who signed up, for the people who run the host. */
export const fetchGuests = (eventId: number, day?: string) =>
  apiGet<GuestList>(`/events/${eventId}/guests`, { params: { day } });

/** Seven days from `start` (YYYY-MM-DD). */
type CampusWeek = { start: string; events: ListedEvent[] };

/** What clubs are doing, for people who are not signed in. */
export const fetchCampusWeek = () => apiGet<CampusWeek>("/events/campus");

export type NextEvent = {
  id: number;
  title: string;
  start: string;
  end: string;
  location: string;
  host: string;
  /** Office hours or tutoring. */
  is_help: boolean;
};

/** What is on now and next on campus, for anyone. */
export const fetchNextEvents = () => apiGet<NextEvent[]>("/events/next");

export const createEvent = (payload: EventPayloadType) =>
  apiPost<CreateEventResponse>("/events", payload);

/** What the flyer of an event says. The picture is not kept. */
export const scanFlyer = async (jpeg: Blob) =>
  (await api.post<Flyer>("/flyers", jpeg, { headers: { "Content-Type": "image/jpeg" } })).data;

/** Only what is in it changes. */
export const updateEvent = (eventId: number, changes: Partial<EventPayloadType>) =>
  apiPatch<EventType>(`/events/${eventId}`, changes);

/** Its poster, from the draft. Null takes it away. */
export const savePicture = async (eventId: number, picture: string | null) => {
  const path = `/events/${eventId}/picture`;
  if (!picture) return api.delete(path);
  const jpeg = await (await fetch(picture)).blob();
  const params = { paper: paperOf(picture).slice(1) };
  return api.put(path, jpeg, { params, headers: { "Content-Type": "image/jpeg" } });
};

export const deleteEvent = (eventId: number) => apiDelete(`/events/${eventId}`);
