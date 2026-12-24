import type { RecurrenceRule } from "./recurrence";

export interface Org {
  id: number;
  name: string;
  description?: string;
  type: "COURSE" | "CLUB" | "ACADEMIC";
  tags?: string[];
  logo?: string | null;
}

export interface AdminInOrg {
  user_id: number;
  andrew_id: string;
  user_email: string;
  org_id: number;
  org_name: string;
  role: string;
  category_id: number | null;
}

export interface GCalLinkPayloadType {
  gcal_link: string;
  org_id: string;
  category_id: string | number;
  /** Follows from the org when left out. */
  event_type?: string;
}

export interface EventPayloadType {
  title: string;
  description: string;
  start_datetime: string;
  end_datetime: string;
  is_all_day: boolean;
  event_timezone: string;
  location: string;
  /** Without a host, the person holds it under their own name. Without a category, it goes into the first one of the host. */
  org_id?: string;
  category_id?: number;
  /** Going is signing up, and the people who run the host see who goes. */
  guest_list?: boolean;
  /** See PosterEvent. */
  poster?: number | null;
  recurrence: "RECURRING" | "ONETIME";
  recurrence_data?: RecurrenceRule & { start_datetime: string };
}

export interface EventOccurrence {
  id: number;
  title: string;
  description: string | null;
  start_datetime: string;
  end_datetime: string;
  location: string;
  is_all_day: boolean;
  event_timezone: string;
  source_url: string | null;
  recurrence: string;
  event_id: number;
  org_id: number;
  category_id: number;
}

export interface Category {
  id: number;
  name: string;
}

export interface CategoryOrg {
  id: number;
  name: string;
  org_id: string;
  organization_name: string;
  created_at: Date | null;
}

/** Everything of a club, for the people who run it. */
export interface Organization {
  org_id: number;
  name: string;
  categories: Category[];
  events: Record<string, EventOccurrence[]>;
}

/** A course or club in a schedule. */
export interface Course {
  org_id: number;
  name: string;
  /** Each semester that has not ended, soonest first. */
  terms: CourseTerm[];
}

export interface Club {
  org_id: number;
  name: string;
  logo: string | null;
}

export interface ClubListing {
  id: number;
  name: string;
  logo: string | null;
  tags: string[];
  /** The first sentence of its description, when that is short enough to say what it is. */
  about: string | null;
  /** The club runs its own page here. */
  managed: boolean;
  next: {
    title: string;
    start_datetime: string;
    is_all_day: boolean;
    event_timezone: string;
    location: string;
    repeats: "weekly" | "other" | null;
  } | null;
}

export type Weekday = "SU" | "MO" | "TU" | "WE" | "TH" | "FR" | "SA";

/** Something a club holds, however often, with the next of its dates or the last one. */
export interface Series {
  event_id: number;
  /** YYYY-MM-DD in the event's timezone. */
  day: string;
  title: string;
  start_datetime: string;
  end_datetime: string;
  is_all_day: boolean;
  event_timezone: string;
  location: string;
  source_url: string | null;
  /** See PosterEvent. */
  poster: number | null;
  repeats: "weekly" | "other" | null;
  /** How many dates come after this one. */
  more_dates: number;
  /** The days it is on in most weeks. "13:00", or null when the time varies. */
  usual_days: { day: Weekday; time: string | null }[];
}

export type HostKind = "club" | "course" | "group";

/** Who keeps the page of a host right, and what the signed-in person has to do with it. */
export interface HostStanding {
  /** Its own people run it here. */
  managed: boolean;
  /** Where its information comes from, when that is known: "TartanConnect". */
  source: string | null;
  yours: boolean;
  /** The person asked to run it, and nobody has decided yet. */
  claimed: boolean;
}

export interface OrgSummary extends HostStanding {
  org_id: number;
  name: string;
  /** "CLUB", "COURSE", or a kind of campus group. */
  type: string | null;
  description: string | null;
  tags: string[];
  website: string | null;
  join_url: string | null;
  logo: string | null;
  upcoming: Series[];
  // Only filled when nothing is upcoming.
  past: Series[];
}

export interface SectionMeeting {
  days: Weekday[];
  start_datetime: string;
  end_datetime: string;
  /** "GHC 4401", when it is known and the person is signed in. */
  room: string | null;
}

export interface ClassSection {
  /** "Lec 1", "A" or "B3". */
  name: string;
  is_lecture: boolean;
  location: string;
  event_timezone: string;
  first_day: string;
  last_day: string;
  meetings: SectionMeeting[];
}

export interface CourseTerm {
  /** "Spring_27" */
  semester: string;
  sections: ClassSection[];
  /** The sections the schedule shows. Empty, with nothing in `needs`, when the course is not taken. */
  chosen: string[];
  needs: "section" | "lecture" | null;
  /** Sections chosen before that are no longer offered. */
  missing: string[];
}

/** Office hours, supplemental instruction or tutoring, as in most weeks. */
export interface HelpHours {
  title: string;
  days: Weekday[];
  /** "14:00" in `timezone`. */
  start: string;
  end: string;
  timezone: string;
  location: string;
}

export interface CourseSummary extends HostStanding {
  org_id: number;
  number: string;
  name: string;
  last_offered: string | null;
  terms: Pick<CourseTerm, "semester" | "sections">[];
  help: HelpHours[];
}

export interface ListedCourse {
  org_id: number;
  number: string;
  name: string;
  /** Lectures first. */
  sections: {
    campus: string;
    is_lecture: boolean;
    /** Sunday is 0. Start and end are minutes after midnight on the clock of its campus. */
    meetings: { days: number[]; start: number; end: number }[];
  }[];
}

/** Every course of the semester that is on or comes next. */
export interface CourseDirectory {
  /** "Spring_27", or null when no courses are known for a coming semester. */
  semester: string | null;
  courses: ListedCourse[];
}

export interface CourseOption {
  id: string;
  number: string;
  title: string;
  label: string;
}

export interface CalendarFields {
  id: string;
  summary: string;
  description: string | null;
  location: string | null;
  timeZone: string;
  primary?: boolean;
  kind?: string;
  etag?: string;
  colorId?: string;
  backgroundColor?: string;
  foregroundColor?: string;
  selected?: boolean;
  accessRole?: string;
  defaultReminders?: { method: string; minutes: number }[];
  conferenceProperties?: { allowedConferenceSolutionTypes: string[] };
}

export interface GCalEvent {
  id?: string;
  title?: string;
  start: string;
  end: string;
  location?: string;
  description?: string;
  source_url?: string;
  allDay?: boolean;
  calendarId: string;
}

/** `expired`: the connection ended without the person disconnecting. */
export type AuthStatus = { authorized: boolean; expired: boolean };

// Generic type for your jsonify response
export type CoursesClubsResponse = {
  courses: Course[];
  clubs: Club[];
  schedule_id?: number;
};

export type ReadIcalLinkResponse = { message: string; calendar_source_id: number };

/** What an import from a calendar link would add. */
export type CalendarPreview = { name: string; events: number; too_old: number; titles: string[] };

export type CalendarImport = { status: string; events: number };

/** One date of an event. A meeting that is posted date by date has another event for each. */
export interface EventDate {
  event_id: number;
  /** YYYY-MM-DD in the event's timezone. */
  day: string;
  start: string;
  end: string;
  location: string;
}

/** What the page of an event says about `date`. */
export interface EventPage {
  id: number;
  title: string;
  description: string | null;
  host: {
    id: number;
    name: string;
    kind: "course" | "club" | "group" | "person";
    /** "15-122" */
    course_number: string | null;
  };
  tags: string[];
  source_url: string | null;
  all_day: boolean;
  timezone: string;
  repeats: "weekly" | "other" | null;
  date: EventDate;
  /** Up to 8, soonest first. */
  next_dates: EventDate[];
  /** Going is signing up, and the people who run the host see the name and email. Say so before they do. */
  guest_list: boolean;
  /** See PosterEvent. */
  poster: number | null;
  /** How many go, and how many of them to this host for the first time. Null when it is too few to say, except for who can edit. */
  going: number | null;
  first_time: number | null;
  /** Null when not signed in. */
  you: { going: boolean; every: boolean } | null;
  can_edit: boolean;
}

/** A class section has no page of its own, only its course ("15-122"). */
export type ClassPage = { class_of: string };

export interface GuestList {
  day: string;
  guests: { name: string; email: string }[];
}

export type CreateEventResponse = { status: string; event_id: number };

export interface BulkCreateAdminsResponse {
  status: string;
  organization: { id: number; name: string };
  categories: { id: number; name: string }[];
  created_users: string[];
  created_admins: {
    user_email: string;
    user_id: number;
    org_id: number;
    category_id: number | null;
  }[];
  existing_admins: string[];
  errors: string[];
}

export interface CalendarSourceType {
  id: number;
  url: string;
  active: boolean;
  category_id: number | null;
  notes: string | null;
  default_event_type: string | null;
  created_by_user_id: number | null;
  event_count: number;
  last_sync_status: string | null;
  last_error: string | null;
  last_fetched_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}
