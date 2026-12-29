import { api, apiGet, apiPost, apiDelete, LONG, patiently } from "./api";
import { AuthStatus, CalendarFields, GCalEvent } from "../types";

export const checkGoogleAuthStatus = () => apiGet<AuthStatus>("/google/calendar/status");

export const listGoogleCalendars = () => apiGet<CalendarFields[]>("/google/calendars", LONG);

export const unauthorizeGoogle = () => apiDelete("/google/unauthorize", undefined, LONG);

/** This browser forgets the access. Signing out does not wait long for it. */
export const leaveGoogle = () => api.delete("/google/session", { timeout: 3000 });

/** `failed`: how many of the calendars could not be read. */
export const fetchGoogleEvents = (calendarIds: string[]) =>
  patiently(() =>
    apiPost<{ events: GCalEvent[]; failed: number }>(
      "/google/calendar/events/bulk",
      { calendarIds },
      LONG,
    ),
  );
