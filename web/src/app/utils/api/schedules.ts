import { api, apiDelete, apiGet, apiPatch, apiPost } from "./api";
import { CoursesClubsResponse } from "../types";

// The bearer token (see api.ts) identifies the user; no ids are sent.

export const getSchedule = async (scheduleId?: string | number): Promise<CoursesClubsResponse> => {
  return apiGet<CoursesClubsResponse>("/schedule/", {
    params: scheduleId != null ? { schedule_id: scheduleId } : undefined,
  });
};

export type ScheduleName = { id: number; name: string };

export const listSchedules = () => apiGet<ScheduleName[]>("/users/schedules");

export const createSchedule = async (name: string): Promise<ScheduleName> => {
  const { schedule_id } = await apiPost<{ schedule_id: number }>("/users/create_schedule", {
    name,
  });
  return { id: schedule_id, name };
};

/** The term a new schedule is for, like "Spring 2027". */
export const getTerm = () => apiGet<{ name: string }>("/users/term");

/** Adds the course too if it is not in the schedule. `null` means not taken that semester. */
export const chooseSection = (
  scheduleId: number,
  orgId: number,
  semester: string,
  section: string | null,
) => api.put(`/schedule/${scheduleId}/courses/${orgId}/section`, { semester, section });

export const renameSchedule = (id: number, name: string) =>
  apiPatch<ScheduleName>(`/users/schedules/${id}`, { name });

export const deleteSchedule = (id: number) =>
  apiDelete("/users/delete_schedule", { data: { schedule_id: id } });

export const exportSchedule = (id: number) =>
  apiGet<Blob>("/schedule/export", { params: { schedule_id: id }, responseType: "blob" });
