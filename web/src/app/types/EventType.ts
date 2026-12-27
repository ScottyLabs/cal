import type { RecurrenceRule } from "../utils/recurrence";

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
  event_type?: string;
  guest_list?: boolean;
  spots?: number | null;
  signup_closes?: string | null;
  signup_url?: string | null;
  is_listed?: boolean;
  poster?: number | null;
  picture?: string | null;
  recurrence_rule?: RecurrenceRule | null; // these two only from fetchEvent
  calendar_source_id?: number | null;
};
