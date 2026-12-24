import { apiDelete, apiGet, apiPatch, apiPost, apiPostWithStatus } from "./api";
import type { CalendarImport, CalendarPreview, CalendarSourceType } from "../types";

export type NewCalendar = { url: string; category_id: number };

export const getCalendars = (orgId: number) =>
  apiGet<CalendarSourceType[]>(`/organizations/${orgId}/calendars`);

/** What linking it would copy, without copying it. */
export const previewCalendar = (orgId: number, calendar: NewCalendar) =>
  apiPostWithStatus<CalendarPreview, NewCalendar>(
    `/organizations/${orgId}/calendars/preview`,
    calendar,
  );

/** Starts copying its events, see `getImport`. */
export const linkCalendar = (orgId: number, calendar: NewCalendar) =>
  apiPost<{ id: number }>(`/organizations/${orgId}/calendars`, calendar);

export const getImport = (orgId: number, id: number) =>
  apiGet<CalendarImport>(`/organizations/${orgId}/calendars/${id}`);

export const showCalendar = (orgId: number, id: number, active: boolean) =>
  apiPatch(`/organizations/${orgId}/calendars/${id}`, { active });

export const unlinkCalendar = (orgId: number, id: number) =>
  apiDelete(`/organizations/${orgId}/calendars/${id}`);
