import type { Dates } from "./dates";
import type { RecurrenceRule } from "./recurrence";
import type { SecondHost } from "./session";

export interface Org {
  id: number;
  name: string;
  type: "COURSE" | "CLUB" | "ACADEMIC";
  logo?: string | null;
}

export interface AdminInOrg {
  user_id: number;
  /** Their Andrew ID when CMU did not give us one. */
  name: string;
  andrew_id: string;
  /** Off until they first sign in. */
  has_account: boolean;
  role: string;
  /** The only part of its events that they can edit, or null for all. */
  category_id: number | null;
}

/** What a host asks people when they sign up. */
export type Question = {
  /** Stays when its text changes, so that the answers do too. */
  id: string;
  text: string;
  /** One of these, or null for any answer. */
  choices: string[] | null;
  /** They can choose more than one. */
  several?: boolean;
  required: boolean;
};

/** A list when they could choose several. */
export type Said = string | string[];

/** By the id of the question. */
export type Answers = Record<string, Said>;

export interface EventPayloadType {
  title: string;
  description: string;
  start_datetime: string;
  end_datetime: string;
  is_all_day: boolean;
  event_timezone: string;
  location: string;
  /** Without a host, the person holds it under their own name. Without a category, it goes into the first one of the host. Null gives an event back to the person. */
  org_id?: string | null;
  category_id?: number;
  /** Going is signing up, and the people who run the host see who goes. */
  guest_list?: boolean;
  /** How many can sign up. The others are on a waitlist. Null for no limit. */
  spots?: number | null;
  /** Of an event that repeats, for its first date. The others close as long before. */
  signup_closes?: string | null;
  /** People sign up on another site. */
  signup_url?: string | null;
  questions?: Question[] | null;
  /** Off for an event that is only for people with the link. */
  is_listed?: boolean;
  /** See PosterEvent. */
  poster?: number | null;
  /** Null for an event that happens once. */
  repeats?: RecurrenceRule | null;
}

/** For which dates of an event that repeats a change is, and what the host says to those who go. */
export type ChangeOfDates = { dates?: Dates; message?: string };

/** Where someone can put an event. Without a category, it goes into the first one of the host. */
export interface CategoryOrg {
  id?: number;
  name?: string;
  org_id: string;
  organization_name: string;
  /** The person hosted for this club or course the last time. */
  is_last?: boolean;
}

/** A course or club in a schedule. */
export interface Course {
  org_id: number;
  name: string;
  /** Each semester that has not ended, soonest first. */
  terms: CourseTerm[];
  /** It is only being added, by choosing a section of it. */
  isNew?: true;
}

/** A course to choose sections of, also one that is not in the schedule. */
export type OpenCourse = Pick<Course, "org_id" | "name"> & {
  terms: Pick<CourseTerm, "semester" | "sections">[];
};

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

/** How many people hear of a change to a date, or to it and all later ones, and whether they also get an email. */
export type Tells = { date: number; later: number; by_email?: boolean };

/** How many go, from ten on, or how many spots are left, when that is few. */
export type Crowd = { going: number } | { left: number };

/** How many were there, or else how many said that they go. */
export type Attendance = { came?: number; going?: number };

/** Something a club holds, however often, with the next of its dates or the last one. */
export interface Series extends Attendance {
  event_id: number;
  /** In the link of an event that only people with the link can see. */
  key?: string | null;
  /** YYYY-MM-DD in the event's timezone. */
  day: string;
  title: string;
  start_datetime: string;
  end_datetime: string;
  is_all_day: boolean;
  event_timezone: string;
  location: string;
  /** See PosterEvent. */
  poster: number | null;
  picture: string | null;
  repeats: "weekly" | "other" | null;
  /** People sign up for it, here or there, and until when. */
  guest_list: boolean;
  signup_url: string | null;
  signup_closes: string | null;
  /** How many dates come after this one. */
  more_dates: number;
  /** The first of them. */
  next_dates: DateLink[];
  /** The days it is on in most weeks. "13:00", or null when the time varies. */
  usual_days: { day: Weekday; time: string | null }[];
  /** The other host, if two hold it together. */
  cohost?: SecondHost | null;
  /** Of what others hold for a course. */
  host?: EventHost;
  /** Who comes to the next date, for the people who host it. */
  people?: { going: number; waiting: number; spots: number | null; is_listed: boolean };
  /** The same for everyone, as in a list. */
  crowd: Crowd | null;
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
  /** The answer to that was no. */
  declined: boolean;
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
  /** Something that comes up is open to people who are not members. */
  is_open: boolean;
  logo: string | null;
  upcoming: Series[];
  /** Only filled when nothing is upcoming, or for its own people. */
  past: Series[];
  /** What clubs and students hold for a course, which its staff has no say in. */
  others?: Series[];
  /** For its own people. */
  followers: number | null;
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
  /** Empty when its time is not known yet. */
  meetings: SectionMeeting[];
  /** When a lecture is also listed, but probably only meets for its exams. It is in nobody's week by itself. */
  evenings?: (SectionMeeting & { next: { event_id: number; day: string } | null })[];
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
  /** The next one on each of `days`. */
  dates: Pick<EventDate, "event_id" | "key" | "day">[];
}

/** A final exam that is still to come. */
export interface FinalExam {
  semester: string;
  /** "Pittsburgh, Pennsylvania" */
  campus: string;
  /** Those it is for, or none when it is for everyone in the course. */
  sections: string[];
  start: string;
  end: string;
  /** "TEP 1403", when it is known and the person is signed in. */
  room: string | null;
}

/** From CMU Courses. What it does not say is empty. */
export interface CourseAbout {
  /** "9 or 12 units" */
  units: string;
  description: string;
  /** "15-112 or 02-120" */
  prerequisites: string;
  corequisites: string;
  /** The courses among those that have a page here. */
  known: string[];
}

export interface CourseSummary extends HostStanding {
  website: string | null;
  about: CourseAbout | null;
  org_id: number;
  number: string;
  name: string;
  last_offered: string | null;
  terms: Pick<CourseTerm, "semester" | "sections">[];
  /** Soonest first. */
  exams: FinalExam[];
  /** The semesters whose final exams are not known yet. */
  exams_unknown: string[];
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
  id: string;
  title?: string;
  start: string;
  end: string;
  location?: string;
  allDay?: boolean;
  /** Off for one that Google shows as free. */
  busy: boolean;
  /** It is one date of several. */
  repeats?: boolean;
  /** Where it is in Google Calendar. */
  link?: string;
  calendarId: string;
}

/** `expired`: the connection ended without the person disconnecting. */
export type AuthStatus = {
  authorized: boolean;
  expired: boolean;
  /** The calendars that the person chose to see here, on any device. */
  shown?: string[] | null;
};

// Generic type for your jsonify response
export type CoursesClubsResponse = {
  courses: Course[];
  clubs: Club[];
  schedule_id?: number;
  /** "Spring 2027" */
  name?: string;
  /** All that the person has a schedule for, newest first. */
  semesters?: {
    id: number;
    name: string;
    /** It has a link for other calendars. */ is_shared?: boolean;
  }[];
  /** What to ask the person: all of setup, or the courses of a new semester. */
  setup?: "first" | "term" | null;
};

/** What an import from a calendar link would add. */
export type CalendarPreview = {
  name: string;
  events: number;
  too_old: number;
  unreadable: number;
  titles: string[];
  /** What to check, when all of the titles are the same: the office hours of a course. */
  lines: string[];
  /** Goes back with the link, so that what was checked here is what is imported. */
  reading?: string | null;
};

export type CalendarImport = { status: string; events: number };

/** One date of an event. A meeting that is posted date by date has another event for each. */
/** One date of an event, enough to open it. */
export type DateLink = {
  event_id: number;
  /** In the link of an event that only people with the link can see. */
  key?: string | null;
  /** YYYY-MM-DD in the event's timezone. */
  day: string;
  start: string;
};

export interface EventDate extends DateLink {
  end: string;
  location: string;
  /** The place that its text names, when `location` does not say where it is. */
  place_in_text?: string | null;
  /** When it would have been, for people who knew that, and what the host said about it to those who go. */
  moved_from: string | null;
  moved_message?: string | null;
}

export interface EventHost {
  id: number;
  name: string;
  logo: string | null;
  kind: "course" | "club" | "group" | "person";
  /** "15-122" */
  course_number: string | null;
}

/** An event that the person can agree to host. */
export interface HostRequest {
  event_id: number;
  /** In the link of an event that only people with the link can see. */
  key?: string | null;
  day: string;
  title: string;
  /** Who asks. */
  host: string;
  /** Who is asked: one of their clubs or courses, or for a site admin one that nobody runs. Null for they themselves. */
  org_id: number | null;
  asked: string | null;
  is_you: boolean;
}

/** What the page of an event says about `date`. */
export interface EventPage {
  id: number;
  /** In the link of an event that only people with the link can see. */
  key?: string | null;
  title: string;
  description: string | null;
  /** Who can come, in a sentence, and what it is about, as its source says. */
  audience?: string | null;
  topics?: string[];
  host: EventHost;
  /** The second one, which holds it together with the first. */
  cohost: EventHost | null;
  /** One that was asked to and has not answered, for its people and those of the first. Of a person only the Andrew ID is known. */
  asked:
    | (Omit<EventHost, "id"> & { id: number | null; can_answer: boolean; is_managed: boolean })
    | null;
  /** Those of its hosts that are run by their own people. */
  managed_by: string[];
  source_url: string | null;
  /** Its page on another site that lists it too. */
  also_at: string | null;
  /** Whether it has the link of an online meeting, which is only there for those who go. */
  has_meeting: boolean;
  meeting_url: string | null;
  /** It comes from a calendar that the host linked. */
  is_linked: boolean;
  all_day: boolean;
  timezone: string;
  repeats: "weekly" | "other" | null;
  date: EventDate;
  /** What the host wrote to the guests of this date, first to last: to this person, or for those who hold it all. */
  messages: { text: string; by: string }[];
  /** All that are still to come, soonest first. */
  next_dates: EventDate[];
  /** Those that are over, the latest first, for the people who hold it. */
  past_dates: (DateLink & Attendance)[];
  /** Going is signing up, and the people who run the host see the name and email. Say so before they do. */
  guest_list: boolean;
  /** How many can sign up, how many of those are taken, and how many people wait for one. Null for no limit. */
  spots: number | null;
  taken: number | null;
  waiting: number;
  /** When sign-ups for this date close. */
  signup_closes: string | null;
  /** People sign up there, and not here. */
  signup_url: string | null;
  /** What the host asks whoever signs up. */
  questions?: Question[];
  /** Off for an event that is only for people with the link. */
  is_listed: boolean;
  /** See PosterEvent. */
  poster: number | null;
  picture: string | null;
  /** How many go, and how many of them to this host for the first time. Null when it is too few to say, except for who can edit. */
  going: number | null;
  first_time: number | null;
  /** Puts this date in Google Calendar, for someone who is not signed in. */
  google_url?: string | null;
  /** Null when not signed in. */
  you: {
    going: boolean;
    every: boolean;
    /** They are one of those who hold it. Site admins are not. */
    hosting: boolean;
    /** Their place in line, from 1. Null when they are in, or never signed up. */
    waiting: number | null;
    /** To the questions, once they signed up. */
    answers?: Answers | null;
    /** When they were checked in at the door. */
    here?: string | null;
  } | null;
  can_edit: boolean;
  /** How many hear of it when this date is canceled, or all from it on. Null for who can't edit it. */
  tells?: Tells | null;
  /** They run only the second host. */
  is_cohost: boolean;
}

/** A class section has no page of its own, only its course ("15-122"). */
export type ClassPage = { class_of: string };

/** An event, or a date of one, that was canceled while people wanted to go. */
export type CanceledPage = {
  canceled: string;
  host: string;
  /** Its page. Nothing for a person, or when it is gone. */
  org: EventHost | null;
  /** YYYY-MM-DD */
  day: string;
  start: string;
  end: string;
  all_day: boolean;
  timezone: string;
  /** See PosterEvent. */
  poster: number | null;
  picture: string | null;
  is_listed: boolean;
  /** What the host said about it, for those who wanted to go. */
  message: string | null;
  /** The next date that is still on, which `useEvent` looks up. */
  next?: EventDate;
};

export interface GuestList {
  day: string;
  /** Whether they can answer a message of the host by email. */
  has_email: boolean;
  questions: Question[];
  /** In the order they signed up. Those who wait for a spot come last. Null once the date is over for a year, and then there are only `counts`. */
  guests: Guest[] | null;
  counts?: GuestCounts;
}

/** `here`: how many came, `of` how many. */
export type GuestCounts = { signed_up: number; waiting: number; here: number; of: number };

export type Guest = {
  id: number;
  name: string;
  email: string;
  waiting: boolean;
  /** In the order of the questions, null where they said nothing. */
  answers: (Said | null)[];
  /** When they were checked in at the door. */
  here: string | null;
};

/** What the screen at the door of an event shows. */
export type AtDoor = {
  /** In the link of the code. Null while check-in is not open. */
  key: string | null;
  here: number;
  signed_up: number;
  /** Who just came, the latest first: "Amy B.". */
  names: { name: string; at: string }[];
};

/** What became of scanning the code. */
export type Scanned = {
  here: string | null;
  /** The key to sign in or up with, which is good for longer. Null for someone who is here. */
  door: string | null;
  is_full: boolean;
};

/** `followers`: how many have it on their calendar now. */
export type CreateEventResponse = { event_id: number; key: string | null; followers?: number };

export interface CalendarSourceType {
  id: number;
  url: string;
  category_id: number;
  event_count: number;
  last_sync_status: string | null;
  last_error: string | null;
  last_fetched_at: string | null;
}
