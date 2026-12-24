import { apiGet, apiPost, apiPostWithStatus, apiPatch, apiDelete } from "./api";
import {
  TagType,
  EventPayloadType,
  GCalLinkPayloadType,
  ReadIcalLinkResponse,
  CreateEventResponse,
  CalendarImport,
  CalendarPreview,
  ClassPage,
  EventPage,
  GuestList,
} from "../types";
import { EventType } from "../../types/EventType";
import type { RecurrenceRule } from "../recurrence";

export const fetchEvent = (eventId: number) => apiGet<EventType>(`/events/${eventId}`);

/** About its next date, or the one on `day` (YYYY-MM-DD). A 404 when the event or that date is gone. */
export const fetchEventPage = (eventId: number, day?: string) =>
  apiGet<EventPage | ClassPage>(`/events/${eventId}/page`, { params: { day } });

/** Who signed up, for the people who run the host. */
export const fetchGuests = (eventId: number, day?: string) =>
  apiGet<GuestList>(`/events/${eventId}/guests`, { params: { day } });

export type CampusEvent = {
  title: string;
  start_datetime: string;
  end_datetime: string;
  is_all_day: boolean;
  event_timezone: string;
  location: string | null;
  org: string;
};

/** Seven days from `start` (YYYY-MM-DD). */
export type CampusWeek = { start: string; events: CampusEvent[] };

/** What clubs are doing, for people who are not signed in. */
export const fetchCampusWeek = () => apiGet<CampusWeek>("/events/campus");

export const fetchTagsForEvent = (eventId: number) => apiGet<TagType[]>(`/events/${eventId}/tags`);

export const fetchAllTags = () => apiGet<TagType[]>(`/events/tags`);

export const createEvent = (payload: EventPayloadType) =>
  apiPost<CreateEventResponse>("/events/create_event", payload);

/** What `readIcalLink` would import, without importing it. */
export const previewIcalLink = (payload: GCalLinkPayloadType) =>
  apiPostWithStatus<CalendarPreview, GCalLinkPayloadType>("/events/preview_gcal_link", payload);

export const fetchImport = (sourceId: number) =>
  apiGet<CalendarImport>(`/events/imports/${sourceId}`);

export const readIcalLink = (payload: GCalLinkPayloadType) =>
  apiPostWithStatus<ReadIcalLinkResponse, GCalLinkPayloadType>("/events/read_gcal_link", payload);

export const updateEvent = async (
  eventId: number,
  payload: {
    updated_event: Partial<EventType>;
    updated_tags?: { name: string }[];
    /** Null makes it a one-time event; left out, the event repeats as before. */
    updated_recurrence?: RecurrenceRule | null;
  },
): Promise<EventType> => {
  return apiPatch(`/events/${eventId}`, payload);
};

export const deleteEventsByParams = async (params: {
  semester?: string;
  org_id?: number;
  category_id?: number;
  event_type?: string;
  source_url?: string;
}): Promise<{ status: string; deleted_events?: number; event_ids?: number[] }> => {
  return apiDelete("/events/batch_delete_events_by_params", {
    data: params,
  });
};

export const deleteEvent = async (
  eventId: number,
): Promise<{ status: string; deleted_event_id: number }> => {
  return apiDelete(`/events/${eventId}`);
};
