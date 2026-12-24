import { api, apiDelete, apiGet, apiPatch, apiPost } from "./api";
import { CoursesClubsResponse } from "../types";

/** The schedule with this id, or the first when it is left out or gone. */
export const getSchedule = (id?: number) =>
  apiGet<CoursesClubsResponse>("/schedule", { params: { schedule_id: id } });

export type ScheduleName = { id: number; name: string };

export const listSchedules = () => apiGet<ScheduleName[]>("/schedules");

export const createSchedule = (name: string) => apiPost<ScheduleName>("/schedules", { name });

/** The term a new schedule is for, like "Spring 2027". */
export const getTerm = () => apiGet<{ name: string }>("/term");

/** Adds the course too if it is not in the schedule. `null` means not taken that semester. */
export const chooseSection = (
  scheduleId: number,
  orgId: number,
  semester: string,
  section: string | null,
) => api.put(`/schedules/${scheduleId}/organizations/${orgId}/section`, { semester, section });

export const renameSchedule = (id: number, name: string) =>
  apiPatch<ScheduleName>(`/schedules/${id}`, { name });

export const deleteSchedule = (id: number) => apiDelete(`/schedules/${id}`);

export const exportSchedule = (id: number) =>
  apiGet<Blob>(`/schedules/${id}/export`, { responseType: "blob" });
