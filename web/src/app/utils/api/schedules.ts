import { API_BASE_URL, api, apiDelete, apiGet, apiPost, LONG } from "./api";
import { CoursesClubsResponse } from "../types";

/** The schedule with this id, or that of this semester when it is left out or gone. */
export const getSchedule = (id?: number) =>
  apiGet<CoursesClubsResponse>("/schedule", { params: { schedule_id: id } });

/** They finished or skipped it, so nobody asks again. */
export const finishSetup = (scheduleId: number) => apiDelete(`/schedules/${scheduleId}/setup`);

export type ScheduleName = { id: number; name: string };

/** One for each semester, newest first. */
export const listSchedules = () => apiGet<ScheduleName[]>("/schedules");

/** Adds the course too if it is not in the schedule. `null` means not taken that semester. */
export const chooseSection = (
  scheduleId: number,
  orgId: number,
  semester: string,
  section: string | null,
) => api.put(`/schedules/${scheduleId}/organizations/${orgId}/section`, { semester, section });

/** Adds the courses in a screenshot, or in the PDF that SIO prints, with their sections. The file is not kept. */
export const scanSchedule = async (id: number, file: Blob) =>
  (
    await api.post<{ added: string[]; missing: string[] }>(`/schedules/${id}/scan`, file, {
      ...LONG,
      headers: { "Content-Type": file.type },
    })
  ).data;

/** The address of the schedule for other calendar apps, which keep reading it. The same until it is turned off. */
export const shareFeed = async (id: number) => {
  const { token } = await apiPost<{ token: string }>(`/schedules/${id}/feed`, {});
  return `${API_BASE_URL}/feeds/${token}.ics`;
};

export const stopFeed = (id: number) => apiDelete(`/schedules/${id}/feed`);
