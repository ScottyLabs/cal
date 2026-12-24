import { apiGet } from "./api";
import { CategoryOrg } from "../types";

/** Where the person can put an event, besides under their own name. */
export const getMyCategories = () => apiGet<CategoryOrg[]>("/me/categories");
