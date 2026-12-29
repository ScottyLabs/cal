import type { Session } from "../app/utils/session";
import type {
  CanceledPage,
  ClassSection,
  CourseSummary,
  CoursesClubsResponse,
  CourseTerm,
  OrgSummary,
  SectionMeeting,
  Series,
} from "../app/utils/types";

/** Times as in Pittsburgh in winter. */
export const meets = (
  days: SectionMeeting["days"],
  start: string,
  end: string,
  room: string | null = null,
): SectionMeeting => ({
  days,
  start_datetime: `2027-01-12T${start}:00-05:00`,
  end_datetime: `2027-01-12T${end}:00-05:00`,
  room,
});

export const section = (
  name: string,
  meetings: SectionMeeting[],
  rest: Partial<ClassSection> = {},
): ClassSection => ({
  name,
  is_lecture: name.startsWith("Lec"),
  location: "Pittsburgh, Pennsylvania",
  event_timezone: "America/New_York",
  first_day: "2027-01-12",
  last_day: "2027-05-05",
  meetings,
  ...rest,
});

export const term = (sections: ClassSection[], rest: Partial<CourseTerm> = {}): CourseTerm => ({
  semester: "Spring_27",
  sections,
  chosen: [],
  needs: null,
  missing: [],
  ...rest,
});

/** Whoever follows this has classes in their week, so that it is known when they are free. */
export const WITH_CLASSES: CoursesClubsResponse = {
  schedule_id: 1,
  courses: [
    {
      org_id: 90,
      name: "90-100 Known",
      terms: [term([section("A", [])], { chosen: ["A"] })],
    },
  ],
  clubs: [],
};

const standing = { managed: false, yours: false, claimed: false, declined: false };

export const courseOf = (rest: Partial<CourseSummary> = {}): CourseSummary => ({
  ...standing,
  org_id: 3,
  number: "15-122",
  name: "Principles of Imperative Computation",
  source: "Schedule of Classes",
  last_offered: null,
  website: null,
  terms: [],
  about: null,
  exams: [],
  exams_unknown: [],
  help: [],
  ...rest,
});

export const clubOf = (rest: Partial<OrgSummary> = {}): OrgSummary => ({
  ...standing,
  org_id: 4,
  name: "Origami Club",
  type: "CLUB",
  description: "We fold paper.",
  tags: ["Social", "Maker Activities"],
  website: "https://origami.example",
  join_url: "https://tartanconnect.cmu.edu/club_signup?club_id=1",
  source: "TartanConnect",
  logo: null,
  is_open: false,
  upcoming: [],
  past: [],
  followers: null,
  ...rest,
});

let id = 100;
export const series = (title: string, start: string, more: Partial<Series> = {}): Series => ({
  event_id: ++id,
  guest_list: false,
  signup_url: null,
  signup_closes: null,
  crowd: null,
  day: start.slice(0, 10),
  title,
  start_datetime: start,
  end_datetime: new Date(Date.parse(start) + 3600_000).toISOString(),
  is_all_day: false,
  event_timezone: "America/New_York",
  location: "DH 1211",
  poster: null,
  picture: null,
  repeats: null,
  more_dates: 0,
  next_dates: [],
  usual_days: [],
  ...more,
});

/** An hour long, on the clock of Pittsburgh in winter: "2027-02-05T10:00". */
export const session = (event_id: number, start: string, rest: Partial<Session>): Session => ({
  event_id,
  day: start.slice(0, 10),
  title: "15122 A",
  start: `${start}:00-05:00`,
  end: `${start.slice(0, 11)}${String(Number(start.slice(11, 13)) + 1).padStart(2, "0")}:00:00-05:00`,
  all_day: false,
  timezone: "America/New_York",
  location: "Pittsburgh, Pennsylvania",
  host_id: 3,
  host: "15-122 Principles of Imperative Computation",
  kind: "class",
  repeats: "weekly",
  going: false,
  every: false,
  semester: "Spring_27",
  campus: "Pittsburgh, Pennsylvania",
  ...rest,
});

export const sessionOf = (event: Series, rest: Partial<Session> = {}): Session => ({
  ...session(event.event_id, event.start_datetime, {}),
  title: event.title,
  start: event.start_datetime,
  end: event.end_datetime,
  all_day: event.is_all_day,
  location: event.location,
  host_id: 4,
  host: "Origami Club",
  kind: "event",
  semester: undefined,
  campus: undefined,
  ...rest,
});

/** A date of an event that does not happen. */
export const canceledOf = (rest: Partial<CanceledPage> = {}): CanceledPage => ({
  canceled: "Board Games",
  host: "KGB",
  org: null,
  day: "2027-02-06",
  start: "2027-02-06T23:00:00Z",
  end: "2027-02-07T01:00:00Z",
  all_day: false,
  timezone: "America/New_York",
  poster: null,
  picture: null,
  is_listed: true,
  message: null,
  ...rest,
});
