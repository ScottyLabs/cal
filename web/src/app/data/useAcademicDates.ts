import { fetchAcademicDates } from "../utils/api/academicDates";
import { LIST, useData } from "./useData";

/** What the university says about single days: breaks, deadlines, finals. */
export const useAcademicDates = (isNeeded = true) =>
  useData(isNeeded ? "all/dates" : "", fetchAcademicDates, LIST);
