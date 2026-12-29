import type { RecurrenceRule } from "../utils/recurrence";
import type { Question, Tells } from "../utils/types";

export type EventType = {
  id: number; //string;
  title: string;
  start_datetime: string; // start_datetime
  end_datetime: string; // end_datetime
  is_all_day: boolean;
  event_timezone?: string;
  location: string;
  user_edited?: string; // i forgot what this is
  org_id: string;
  org?: string;
  org_type?: string;
  category_id: string;
  source_url?: string;
  description?: string;
  topics?: string[] | null;
  guest_list?: boolean;
  spots?: number | null;
  signup_closes?: string | null;
  signup_url?: string | null;
  questions?: Question[] | null;
  is_listed?: boolean;
  poster?: number | null;
  picture?: string | null;
  /** In the link of an event that only people with the link can see. */
  key?: string | null;
  /** Its second host, which has agreed or not yet. A person is asked by their Andrew ID. */
  cohost?: {
    id: number | null;
    name: string;
    andrew_id?: string | null;
    agreed: boolean;
  } | null;
  recurrence_rule?: RecurrenceRule | null; // these only from fetchEvent
  /** How many people hear of a change to the date that is edited, and to that and all later ones. */
  tells?: Tells;
  /** Of an event that repeats, the date that is edited: YYYY-MM-DD. */
  day?: string;
  calendar_source_id?: number | null;
  /** It can get another host, because nobody goes yet. */
  can_move?: boolean;
};
