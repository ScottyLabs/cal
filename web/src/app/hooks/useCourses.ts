import { getCourseDirectory } from "../utils/api/organizations";
import { useDirectory } from "./useDirectory";

/** Every course of the semester that is on or comes next. */
export const useCourses = () => useDirectory("courses", getCourseDirectory);
