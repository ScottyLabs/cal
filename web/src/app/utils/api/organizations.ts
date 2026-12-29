import { api, apiGet, apiPost, apiPatch, apiDelete, putJpeg } from "./api";
import { AdminInOrg, ClubListing, CourseDirectory, CourseSummary, Org, OrgSummary } from "../types";

export const getClubDirectory = () => apiGet<ClubListing[]>("/clubs");

/** In quarters of an hour, for seven days from `start` (YYYY-MM-DD): how many followers are busy then, and how many are free for all of an event that starts then. */
export type FreeTimes = {
  host: number;
  start: string;
  followers: number;
  busy: number[][];
  free: number[][];
};

/** Nothing with too few followers to say it without saying who. */
export const getFreeTimes = async (orgId: number, start: string, minutes: number) => {
  const times = await apiGet<Pick<FreeTimes, "followers" | "busy" | "free"> | null>(
    `/organizations/${orgId}/free-times?start=${start}&minutes=${minutes}`,
  );
  return times ? { ...times, host: orgId, start } : undefined;
};

/** What its page says about it. Empty is none. */
export const updateOrganization = (
  orgId: number,
  about: {
    website: string;
    description?: string;
    name?: string;
    tags?: string[];
    join_url?: string;
  },
) => apiPatch(`/organizations/${orgId}`, about);

/** The clubs and courses that the person helps to run, by name. */
export const getMyOrganizations = () => apiGet<Org[]>("/me/organizations");

export const addOrgToSchedule = (scheduleId: number, orgId: number) =>
  api.put(`/schedules/${scheduleId}/organizations/${orgId}`);

export const removeOrgFromSchedule = (scheduleId: number, orgId: number) =>
  apiDelete(`/schedules/${scheduleId}/organizations/${orgId}`);

/** `sections`: how many it has, because a large one is more likely the one that is meant. */
export type CourseName = { id: number; name: string; managed: boolean; sections: number };

export const getCourseNames = () => apiGet<CourseName[]>("/courses/names");

export const getPeople = (orgId: number) => apiGet<AdminInOrg[]>(`/organizations/${orgId}/people`);

export const getOrgSummary = (orgId: string) =>
  apiGet<OrgSummary>(`/organizations/${encodeURIComponent(orgId)}/summary`);

export const getCourse = (courseNumber: string) =>
  apiGet<CourseSummary>(`/courses/${encodeURIComponent(courseNumber)}`);

/** The directory as it is sent: short, because it has thousands of sections. */
type PackedDirectory = {
  semester: string | null;
  campuses: string[];
  courses: [
    org_id: number,
    number: string,
    name: string,
    sections: [
      campus: number,
      isLecture: 0 | 1,
      meetings: [days: string, start: number, end: number][],
    ][],
  ][];
};

export const getCourseDirectory = async (): Promise<CourseDirectory> => {
  const { semester, campuses, courses } = await apiGet<PackedDirectory>("/courses");
  return {
    semester,
    courses: courses.map(([org_id, number, name, sections]) => ({
      org_id,
      number,
      name,
      sections: sections.map(([campus, isLecture, meetings]) => ({
        campus: campuses[campus]!,
        is_lecture: isLecture === 1,
        meetings: meetings.map(([days, start, end]) => ({
          days: Array.from(days, Number),
          start,
          end,
        })),
      })),
    })),
  };
};

// COURSE orgs are named "15-122 Principles of Imperative Computation".
export const coursePath = (orgName: string) => `/courses/${orgName.split(" ")[0]}`;

/** "15-122" for a course, the whole name for a club. */
export const shortName = (orgName: string) => /^\d\d-\d{3}\b/.exec(orgName)?.[0] ?? orgName;

/** Says who of them had access `already`. */
export const addPeople = (orgId: number, emails: string[], role: string) =>
  apiPost<{ already: string[] }>(`/organizations/${orgId}/people`, { emails, role });

/** A `categoryId` of null means the whole org. */
export const updatePerson = (
  orgId: number,
  userId: number,
  role: string,
  categoryId: number | null,
) => apiPatch(`/organizations/${orgId}/people/${userId}`, { role, category_id: categoryId });

export const removePerson = (orgId: number, userId: number) =>
  apiDelete(`/organizations/${orgId}/people/${userId}`);

/** From `toLogo`. */
export const saveLogo = (orgId: number, jpeg: Blob) =>
  putJpeg(`/organizations/${orgId}/logo`, jpeg);

export const deleteOrganization = (orgId: number) => apiDelete(`/organizations/${orgId}`);
