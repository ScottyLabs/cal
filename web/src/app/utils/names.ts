import { getClubDirectory, getCourseNames } from "./api/organizations";
import { type OrgOption, toOption } from "./orgSearch";

/** Fetched once, when it is first used. A failure is not kept. */
function once<T>(load: () => Promise<T>) {
  let kept: Promise<T> | undefined;
  return () =>
    (kept ??= load().catch((error: unknown) => {
      kept = undefined;
      throw error;
    }));
}

/** Every course by number. Thousands of rows, the same for everyone. */
export const loadCourseNames = once(async (): Promise<OrgOption[]> => {
  const courses = await getCourseNames();
  return courses
    .map(({ id, name }) => toOption(id, name))
    .sort((a, b) => a.name.localeCompare(b.name));
});

export const loadClubNames = once(getClubDirectory);
