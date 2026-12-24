import type { AcademicDate } from "../academicDates";
import { apiGet } from "./api";

export const fetchAcademicDates = () => apiGet<AcademicDate[]>("/academic-dates");
