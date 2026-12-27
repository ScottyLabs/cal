import { API_BASE_URL, api, apiDelete, apiGet, apiPatch, apiPost } from "./api";
import { CoursesClubsResponse } from "../types";

/** The schedule with this id, or the first when it is left out or gone. */
export const getSchedule = (id?: number) =>
  apiGet<CoursesClubsResponse>("/schedule", { params: { schedule_id: id } });

export type ScheduleName = { id: number; name: string };

export const listSchedules = () => apiGet<ScheduleName[]>("/schedules");

export const createSchedule = (name: string) => apiPost<ScheduleName>("/schedules", { name });

/** The one of a new user. In a second tab it is the same one. */
export const createFirstSchedule = (name: string) =>
  apiPost<ScheduleName>("/schedules", { name, first: true });

/** The term a new schedule is for, like "Spring 2027". */
export const getTerm = () => apiGet<{ name: string }>("/term");

/** Adds the course too if it is not in the schedule. `null` means not taken that semester. */
export const chooseSection = (
  scheduleId: number,
  orgId: number,
  semester: string,
  section: string | null,
) => api.put(`/schedules/${scheduleId}/organizations/${orgId}/section`, { semester, section });

/** Adds the courses in a screenshot, with their sections. The picture is not kept. */
export const scanSchedule = async (id: number, jpeg: Blob) =>
  (
    await api.post<{ added: string[]; missing: string[] }>(`/schedules/${id}/scan`, jpeg, {
      headers: { "Content-Type": "image/jpeg" },
    })
  ).data;

export const renameSchedule = (id: number, name: string) =>
  apiPatch<ScheduleName>(`/schedules/${id}`, { name });

export const deleteSchedule = (id: number) => apiDelete(`/schedules/${id}`);

/** The address of the schedule for other calendar apps, which keep reading it. The same until it is turned off. */
export const shareFeed = async (id: number) => {
  const { token } = await apiPost<{ token: string }>(`/schedules/${id}/feed`, {});
  return `${API_BASE_URL}/feeds/${token}.ics`;
};

export const stopFeed = (id: number) => apiDelete(`/schedules/${id}/feed`);
