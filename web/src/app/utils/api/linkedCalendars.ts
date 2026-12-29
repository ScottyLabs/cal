import { apiDelete, apiGet, apiPost, LONG } from "./api";
import type { CalendarImport, CalendarPreview, CalendarSourceType } from "../types";

/** Without a category, its events go into the first one of the host. */
type NewCalendar = { url: string; category_id?: number; reading?: string | null };

export const getCalendars = (orgId: number) =>
  apiGet<CalendarSourceType[]>(`/organizations/${orgId}/calendars`);

/** What linking it would copy, without copying it. */
export const previewCalendar = (orgId: number, calendar: NewCalendar) =>
  apiPost<CalendarPreview>(`/organizations/${orgId}/calendars/preview`, calendar, LONG);

/** Starts copying its events, see `getImport`. One that is linked already is read again. */
export const linkCalendar = (orgId: number, calendar: NewCalendar) =>
  apiPost<{ id: number }>(`/organizations/${orgId}/calendars`, calendar);

export const getImport = (orgId: number, id: number) =>
  apiGet<CalendarImport>(`/organizations/${orgId}/calendars/${id}`);

export const unlinkCalendar = (orgId: number, id: number) =>
  apiDelete(`/organizations/${orgId}/calendars/${id}`);
