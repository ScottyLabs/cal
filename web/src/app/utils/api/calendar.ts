import { api, apiGet, apiPost } from "./api";
import { type Change, onSameDay, type Session } from "../session";

/** Everything relevant to the person from `start` up to `end`, both YYYY-MM-DD. `course_id` adds a course they do not follow. */
export const fetchSessions = async (params: {
  schedule_id: number | null;
  start: string;
  end: string;
  course_id?: number;
}) => (await apiGet<Session[]>("/calendar/", { params })).map(onSameDay);

/** Makes the changes in order, or none of them. */
export const saveGoing = (scheduleId: number | null, changes: Change[]) =>
  api.put("/calendar/going", { schedule_id: scheduleId, changes });

/** Makes the CMUCal calendar in Google equal to what the person goes to. Google keeps the schedule it has until another one is `changed`. */
export const syncGoogle = (scheduleId: number | null, changed: boolean) =>
  apiPost("/google/sync", { schedule_id: scheduleId, changed });
