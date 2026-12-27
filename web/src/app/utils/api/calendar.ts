import { api, apiGet, apiPost } from "./api";
import { type Change, onSameDay, type Session } from "../session";

/** One that a browser cannot read does not take the others with it. */
function readable(session: Session): Session[] {
  try {
    return [onSameDay(session)];
  } catch (error) {
    console.error("Failed to read an event", session.event_id, error);
    return [];
  }
}

/** Everything relevant to the person from `start` up to `end`, both YYYY-MM-DD. `course_id` adds a course they do not follow. */
export const fetchSessions = async (params: {
  schedule_id: number | null;
  start: string;
  end: string;
  course_id?: number;
}) => (await apiGet<Session[]>("/calendar", { params })).flatMap(readable);

/** What clubs and the university hold from `start` up to `end`, for someone who is not signed in. */
export const fetchCampusSessions = async (params: { start: string; end: string }) =>
  (await apiGet<Session[]>("/calendar/campus", { params })).flatMap(readable);

/** Makes the changes in order, or none of them. */
export const saveGoing = (scheduleId: number | null, changes: Change[]) =>
  api.put("/calendar/going", { schedule_id: scheduleId, changes });

/** Makes the CMUCal calendar in Google equal to what the person goes to. Google keeps the schedule it has until another one is `changed`. */
export const syncGoogle = (scheduleId: number | null, changed: boolean) =>
  apiPost("/google/sync", { schedule_id: scheduleId, changed });
