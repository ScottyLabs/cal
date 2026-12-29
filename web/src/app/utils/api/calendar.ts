import { api, apiGet, apiPost, LONG, patiently } from "./api";
import { type Change, onSameDay, type Session } from "../session";
import type { Answers, Crowd } from "../types";

/** One that a browser cannot read does not take the others with it. */
function readable<T extends Session>(session: T): T[] {
  try {
    return [{ ...session, ...onSameDay(session) }];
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

/** The events that the person went to, the latest first. */
export const fetchPast = async () =>
  (await apiGet<Session[]>("/calendar/past")).flatMap(readable);

/** What clubs and the university hold from `start` up to `end`, for someone who is not signed in. */
export const fetchCampusSessions = async (params: { start: string; end: string }) =>
  (await apiGet<Session[]>("/calendar/campus", { params })).flatMap(readable);

/** By event and day, "41737/2027-01-18", and only where there is something to say. */
export const fetchCrowds = () => apiGet<Record<string, Crowd>>("/events/crowds");

/** `reason`: what they have in common with it, or why anyone would go. */
export type Suggested = Session & { reason: string };

/** A few events for someone who is new, the best first. */
export const fetchSuggested = async () =>
  (await apiGet<Suggested[]>("/calendar/suggested")).flatMap(readable);

/** Makes the changes in order, or none of them. */
export const saveGoing = (scheduleId: number | null, changes: Change[]) =>
  api.put("/calendar/going", { schedule_id: scheduleId, changes });

/** Changes what the person said to the questions of an event that they signed up for. */
export const saveAnswers = ({ event_id, day }: Session, answers: Answers) =>
  api.put("/calendar/answers", { event_id, day, answers });

/** Makes the CMUCal calendar in Google equal to what the person goes to this semester. `is_synced` is false while an earlier sync is still running, which then goes around once more. */
export const syncGoogle = () =>
  patiently(() => apiPost<{ is_synced: boolean }>("/google/sync", {}, LONG));
