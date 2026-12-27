import type { AcademicDate } from "../academicDates";
import { apiGet, NOT_LONG } from "./api";

export const fetchAcademicDates = () => apiGet<AcademicDate[]>("/academic-dates", NOT_LONG);
