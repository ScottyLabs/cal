import type { Busy, Marks, MyDays, Person, PlanWhen } from "../plan";
import type { CreateEventResponse } from "../types";
import { api, apiDelete, apiGet, apiPatch, apiPost } from "./api";

/** What the link says to anyone. */
export type PlanAbout = PlanWhen & {
  title: string;
  location: string;
  description: string;
  /** Who wants to find a time, and the club or course it is for. */
  asks: string;
  host: string | null;
  timezone: string;
  /** Once the time was chosen. */
  event_id: number | null;
  event_key: string | null;
};

/** For someone who is signed in. */
export type Plan = PlanAbout & {
  version: string;
  is_yours: boolean;
  you: {
    /** Their own classes and events. Nobody else gets these. */
    taken: MyDays;
    /** What they marked. Null until they answered. */
    marked: Busy | null;
    /** When they are free although something of theirs is on. */
    skips: Busy;
    has_classes: boolean;
  };
  people: Person[];
};

type NewPlan = PlanWhen & {
  title: string;
  location: string;
  description: string;
  event_timezone: string;
  poster?: number | null;
  org_id?: string;
  category_id?: number;
};

export const createPlan = (plan: NewPlan) => apiPost<{ token: string }>("/plans", plan);

/** One that the person made or answered, and that has no time yet. */
export type OpenPlan = {
  token: string;
  title: string;
  is_yours: boolean;
  /** Besides their own, if they made it. */
  answers: number;
};

export const fetchPlans = () => apiGet<OpenPlan[]>("/plans");

/** Nothing when `known` is still the latest version. */
export const fetchPlan = async (token: string, known?: string) =>
  (await apiGet<Plan | PlanAbout | "">(`/plans/${token}`, { params: { known } })) || undefined;

export type PlanChange = PlanWhen & Pick<PlanAbout, "title" | "location" | "description">;

export const changePlan = (token: string, change: PlanChange) =>
  apiPatch(`/plans/${token}`, change);

export const deletePlan = (token: string) => apiDelete(`/plans/${token}`);

export const saveAnswer = (token: string, marks: Marks) => api.put(`/plans/${token}/answer`, marks);

export const deleteAnswer = (token: string, userId: number) =>
  apiDelete(`/plans/${token}/answers/${userId}`);

export const chooseTime = (token: string, start: string) =>
  apiPost<CreateEventResponse>(`/plans/${token}/event`, { start });
