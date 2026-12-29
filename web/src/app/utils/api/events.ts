import { API_BASE_URL, api, apiGet, apiPost, apiPatch, apiDelete, LONG, putJpeg } from "./api";
import type { CanceledPage, ChangeOfDates } from "../types";
import {
  EventPayloadType,
  CreateEventResponse,
  ClassPage,
  EventPage,
  GuestList,
  AtDoor,
  Scanned,
  HostRequest,
} from "../types";
import { EventType } from "../../types/EventType";
import type { ListedEvent } from "../event";
import type { Session } from "../session";
import type { Flyer } from "../flyer";
import { paperOf, pictureUrl } from "../poster";

/** As it is edited. One that repeats is as on `day` (YYYY-MM-DD), and as if that was its first date. */
export const fetchEvent = (eventId: number, day?: string) =>
  apiGet<EventType>(`/events/${eventId}`, { params: { day } });

/** About its next date, or the one on `day` (YYYY-MM-DD). A 404 when the event or that date is gone, or when it needs another `key`. */
export const fetchEventPage = ({ id, key }: { id: number; key?: string }, day?: string) =>
  apiGet<EventPage | ClassPage | CanceledPage>(`/events/${id}/page`, { params: { day, key } });

/** Who signed up, for the people who run the host. */
export const fetchGuests = (eventId: number, day?: string) =>
  apiGet<GuestList>(`/events/${eventId}/guests`, { params: { day } });

/** Says that a guest is there on that day, or that they are not after all. */
export const saveHere = (eventId: number, day: string, guestId: number, isHere: boolean) =>
  api.request({
    method: isHere ? "PUT" : "DELETE",
    url: `/events/${eventId}/guests/${guestId}/here`,
    params: { day },
  });

/** Takes someone off the guest list of that day. */
export const removeGuest = (eventId: number, day: string, guestId: number) =>
  apiDelete(`/events/${eventId}/guests/${guestId}`, undefined, { params: { day } });

/** Checks in someone who did not sign up, and says who that is: nobody signed in with an Andrew ID that has no account, so it can be a typo. */
export const letIn = async (eventId: number, day: string, andrewId: string) =>
  (
    await api.post<{ id: number; name: string; has_account: boolean }>(
      `/events/${eventId}/guests/here`,
      { andrew_id: andrewId },
      { params: { day } },
    )
  ).data;

/** For the screen at the door, for the people who run the host. */
export const fetchDoor = (eventId: number, day: string) =>
  apiGet<AtDoor>(`/events/${eventId}/door`, { params: { day } });

/** The person scanned the code of that day at the door. `door`: its key. A 409 when check-in is not open on that day, a 410 when the code is too old. */
export const scanDoor = async (
  { id, key }: { id: number; key?: string | null },
  code: { day: string; door: string },
) => (await api.post<Scanned>(`/events/${id}/door`, code, { params: { key } })).data;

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
  (await api.post<Flyer>("/flyers", jpeg, { ...LONG, headers: { "Content-Type": "image/jpeg" } }))
    .data;

/** Only what is in it changes. From one date on, that makes another event, which is the one in the answer. */
export const updateEvent = (eventId: number, changes: Partial<EventPayloadType> & ChangeOfDates) =>
  apiPatch<EventType>(`/events/${eventId}`, changes);

/** Its poster, from the draft: a new one, or that of the event which is used again. Null takes it away. */
export const savePicture = async (eventId: number, picture: string | null) => {
  const path = `/events/${eventId}/picture`;
  if (!picture) return api.delete(path);
  const jpeg = await (await fetch(pictureUrl(picture))).blob();
  return putJpeg(path, jpeg, { paper: paperOf(picture).slice(1) });
};

/** Asks a course, a club or a person to host it too. Someone who runs both has not to be asked. */
export const askHost = (eventId: number, host: { org_id: number } | { andrew_id: string }) =>
  api.put(`/events/${eventId}/host`, host);

/** The events that others ask the person, or what they run, to host. */
export const getHostRequests = () => apiGet<HostRequest[]>("/me/host-requests");

export const acceptHosting = (eventId: number) => api.post(`/events/${eventId}/host`);

/** Says no, or takes the second host off. */
export const removeHost = (eventId: number) => apiDelete(`/events/${eventId}/host`);

/** All of it, or only some dates. */
export const deleteEvent = (eventId: number, change: ChangeOfDates = {}) =>
  apiDelete(`/events/${eventId}`, change);

type GuestMessage = { day: string; message: string; waiting: boolean; can_reply: boolean };

/** To everyone with a spot on that day, and to those `waiting` too. Says to how many. */
export const messageGuests = (eventId: number, message: GuestMessage) =>
  apiPost<{ sent: number }>(`/events/${eventId}/guests/message`, message);

/** One date of an event, for other calendar apps. */
export const eventFile = ({ event_id, day, key }: Pick<Session, "event_id" | "day" | "key">) => {
  const query = new URLSearchParams({ day, ...(key && { key }) });
  return `${API_BASE_URL}/events/${event_id}/calendar.ics?${query.toString()}`;
};
