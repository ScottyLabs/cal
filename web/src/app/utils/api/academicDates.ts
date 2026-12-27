import type { AcademicDate } from "../academicDates";
import { once } from "../helpers";
import { apiGet, NOT_LONG } from "./api";

export const fetchAcademicDates = once(() =>
  apiGet<AcademicDate[]>("/academic-dates", NOT_LONG),
);
