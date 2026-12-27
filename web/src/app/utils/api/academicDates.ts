import type { AcademicDate } from "../academicDates";
import { once } from "../helpers";
import { apiGet } from "./api";

export const fetchAcademicDates = once(() => apiGet<AcademicDate[]>("/academic-dates"));
