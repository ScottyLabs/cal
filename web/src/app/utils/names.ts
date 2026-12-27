import { getClubDirectory, getCourseNames } from "./api/organizations";
import { once } from "./helpers";
import { type OrgOption, toOption } from "./orgSearch";

/** Every course by number. Thousands of rows, the same for everyone. */
export const loadCourseNames = once(async (): Promise<(OrgOption & { managed: boolean })[]> => {
  const courses = await getCourseNames();
  return courses
    .map(({ id, name, managed }) => ({ ...toOption(id, name), managed }))
    .sort((a, b) => a.name.localeCompare(b.name));
});

export const loadClubNames = once(getClubDirectory);
