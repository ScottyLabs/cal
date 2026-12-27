import { getClubDirectory, getCourseNames } from "./api/organizations";
import { get } from "../data/store";
import { LIST } from "../data/useData";
import { type OrgOption, toOption } from "./orgSearch";

async function loadCourses(): Promise<(OrgOption & { managed: boolean })[]> {
  const courses = await getCourseNames();
  return courses
    .map(({ id, name, managed }) => ({ ...toOption(id, name), managed }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Every course by number. Thousands of rows, the same for everyone. */
export const loadCourseNames = () => get("all/names", loadCourses, LIST.fresh);

export const loadClubNames = () => get("all/clubs", getClubDirectory, LIST.fresh);
