import { api, apiGet, apiPost, apiDelete, LONG, patiently } from "./api";
import { AuthStatus, CalendarFields, GCalEvent } from "../types";

export const checkGoogleAuthStatus = () => apiGet<AuthStatus>("/google/calendar/status");

export const listGoogleCalendars = () => apiGet<CalendarFields[]>("/google/calendars", LONG);

export const unauthorizeGoogle = () => apiDelete("/google/unauthorize", undefined, LONG);

/** This browser forgets the access. Signing out does not wait long for it. */
export const leaveGoogle = () => api.delete("/google/session", { timeout: 3000 });

/** From `start` up to `end` (YYYY-MM-DD). `failed`: the calendars that could not be read. */
export const fetchGoogleEvents = (calendarIds: string[], days: { start: string; end: string }) =>
  patiently(() =>
    apiPost<{ events: GCalEvent[]; failed: string[] }>(
      `/google/calendar/events/bulk?start=${days.start}&end=${days.end}`,
      { calendarIds },
      LONG,
    ),
  );
