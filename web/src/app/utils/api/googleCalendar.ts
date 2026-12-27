import { apiGet, apiPost, apiDelete } from "./api";
import { AuthStatus, CalendarFields, GCalEvent } from "../types";

export const checkGoogleAuthStatus = () => apiGet<AuthStatus>("/google/calendar/status");

export const listGoogleCalendars = () => apiGet<CalendarFields[]>("/google/calendars");

export const unauthorizeGoogle = () => apiDelete("/google/unauthorize");

/** This browser forgets the access. */
export const leaveGoogle = () => apiDelete("/google/session");

/** `failed`: how many of the calendars could not be read. */
export const fetchGoogleEvents = (calendarIds: string[]) =>
  apiPost<{ events: GCalEvent[]; failed: number }>("/google/calendar/events/bulk", { calendarIds });
