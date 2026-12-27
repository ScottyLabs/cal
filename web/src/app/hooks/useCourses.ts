import { LIST, useData } from "../data/useData";
import { getCourseDirectory } from "../utils/api/organizations";

/** Every course of the semester that is on or comes next. */
export function useCourses() {
  const { data, error, retry } = useData("all/courses", getCourseDirectory, LIST);
  return { data, failed: !!error, retry };
}
