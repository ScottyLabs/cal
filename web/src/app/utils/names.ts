import { getClubDirectory, getCourseNames } from "./api/organizations";
import { once } from "./helpers";
import { type OrgOption, toOption } from "./orgSearch";

/** Every course by number. Thousands of rows, the same for everyone. */
export const loadCourseNames = once(async (): Promise<OrgOption[]> => {
  const courses = await getCourseNames();
  return courses
    .map(({ id, name }) => toOption(id, name))
    .sort((a, b) => a.name.localeCompare(b.name));
});

export const loadClubNames = once(getClubDirectory);
