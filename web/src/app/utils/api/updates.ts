import type { Session } from "../session";
import type { EventHost } from "../types";
import { api, apiGet, NOT_LONG } from "./api";

/** One thing that changed. `quote` is what a person wrote. */
export type Change = { quote?: string } & (
  | {
      kind: "moved";
      /** When and where it was, as the person knew it. */
      was: string;
      was_place: string;
      /** Its later dates also moved. */
      later: boolean;
    }
  /** With so many more of its dates, or `events` of the same host. */
  | { kind: "canceled"; more: number; events?: boolean }
  /** Got a spot, or lost it. `held`: they were one of its hosts until now, who need none. */
  | { kind: "in" | "waiting"; held?: boolean }
  /** A host took them off the guest list. */
  | { kind: "removed" }
  /** An event they run is not where it came from any more, a `site` or else a linked calendar. It is still on here. */
  | { kind: "gone"; site: string | null }
  /** `by` chose a time for an event that had none. */
  | { kind: "time"; by: string }
  | { kind: "message"; by: string }
  /** Someone who saw an event they run says what is wrong with it. */
  | { kind: "problem" }
  /** `by` hosts it too now, and sees who signed up. */
  | { kind: "cohost"; by: string; has_questions?: boolean }
  /** What became of their invite to co-host. */
  | { kind: "answered"; by: string; answer: "yes" | "no" | "left" }
  /** To host it together. `asked` is one of their courses or clubs, or null for they themselves. */
  | { kind: "host"; asked: string | null }
  /** Someone asks to manage a course or club of theirs. */
  | { kind: "claim"; claim_id: number; by: string; andrew_id: string }
  /** For site admins: what people sent, of which so many say that an event is unsafe. */
  | { kind: "feedback"; unsafe: number; other: number }
  /** `by` lets them run a course or club. */
  | { kind: "added"; by: string; role: "admin" | "manager" }
  /** What became of their own request. */
  | { kind: "decided"; approved: boolean }
);

type UpdateDate = Pick<
  Session,
  "event_id" | "key" | "day" | "start" | "end" | "all_day" | "timezone" | "location"
>;

/** All that changed about one date of an event, or about a request. */
export type Update = {
  /** What is seen with it. What asks for an answer is not among them. */
  ids: number[];
  title: string;
  /** Null for a club that was asked for and never added. */
  host: EventHost | null;
  date: UpdateDate | null;
  changes: Change[];
};

/** `at` is the time of the answer, on the clock of the API. `waiting`: how much site admins have not dealt with, requests too. */
export type Updates = { at: string; updates: Update[]; waiting?: number };

/** What changed, through the day that they saw it. */
export const fetchUpdates = () => apiGet<Updates>("/me/updates", NOT_LONG);

/** They were on the screen as they were `at` that time. */
export const seeUpdates = (ids: number[], at: string) => api.post("/me/updates/seen", { ids, at });
