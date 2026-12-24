import { EventInput } from "@fullcalendar/core";
import type { RecurrenceRule } from "./recurrence";

export interface Event {
  _id: {
    $oid: string;
  };
  resource_type: string;
  instructor: string | null;
  course_id: string;
  course_name: string;
  start_datetime: string;
  end_datetime: string;
  location: string;
  professor: string | null;
  resource_source: string;
}

export interface CourseOption {
  id: string;
  type: string;
  selected: boolean;
}

export interface Course {
  id: string;
  courseId: string;
  name: string;
  section: string;
  options: CourseOption[];
}

export interface ClubOption {
  id: string;
  type: string;
  selected: boolean;
}

export interface Club {
  id: string;
  name: string;
  options: ClubOption[];
}

export interface Org {
  id: number;
  name: string;
  description?: string;
  type: "COURSE" | "CLUB" | "ACADEMIC";
  tags?: string[];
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
  source_url: string;
  category_id: number;
  org_id: string;
  event_tags: string[];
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

export interface Organization {
  org_id: number;
  name: string;
  categories: Category[];
  events: Record<string, EventOccurrence[]>;
}

export interface Course extends Organization {
  type: "COURSE" | "ACADEMIC";
  /** Each semester that has not ended, soonest first. */
  terms: CourseTerm[];
}

export interface Club extends Organization {
  type: "CLUB";
  description?: string | null;
}

interface ClubDate {
  start_datetime: string;
  is_all_day: boolean;
  event_timezone: string;
}

export interface ClubListing {
  id: number;
  name: string;
  topics: string[];
  next: ClubDate | null;
  last: ClubDate | null;
}

export interface OrgSummary {
  org_id: number;
  name: string;
  type: string | null;
  description: string | null;
  topics: string[];
  upcoming: (EventOccurrence & { org: string })[];
  // Only filled when nothing is upcoming.
  past: (EventOccurrence & { org: string })[];
}

export interface SectionMeeting {
  days: ("SU" | "MO" | "TU" | "WE" | "TH" | "FR" | "SA")[];
  start_datetime: string;
  end_datetime: string;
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

/** A section on the course page. `starts`: when each meeting happens, breaks left out. */
export type ScheduledSection = Omit<ClassSection, "meetings"> & {
  meetings: (SectionMeeting & { starts: string[] })[];
};

export interface CourseSummary {
  org_id: number;
  number: string;
  name: string;
  last_offered: string | null;
  terms: { semester: string; sections: ScheduledSection[] }[];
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

export interface FullCalendarEvent {
  id: string;
  title: string;
  start: string | Date;
  end: string | Date;
  allDay?: boolean;
  classNames?: string[];
  extendedProps: {
    calendarId: string;
    location?: string;
    description?: string;
    source_url?: string;
    event_id?: string;
  };
}

/** `expired`: the connection ended without the person disconnecting. */
export type AuthStatus = { authorized: boolean; expired: boolean };

export interface ClubOrganization {
  id: number;
  name: string;
  description: string;
}

// Generic type for your jsonify response
export type CoursesClubsResponse = {
  courses: Course[];
  clubs: Club[];
  schedule_id?: number;
};

export interface TagType {
  id: number;
  name: string;
}

export type ReadIcalLinkResponse = { message: string; calendar_source_id: number };

/** What an import from a calendar link would add. */
export type CalendarPreview = { name: string; events: number; too_old: number; titles: string[] };

export type CalendarImport = { status: string; events: number };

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
