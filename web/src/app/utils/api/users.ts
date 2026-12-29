import { apiDelete, apiGet, apiPatch, LONG } from "./api";
import { CategoryOrg } from "../types";

/** Where the person can put an event, besides under their own name. */
export const getMyCategories = () => apiGet<CategoryOrg[]>("/me/categories");

/** With everything about the person, and the calendar we made in their Google account if that is connected. */
export const deleteAccount = () => apiDelete("/me", undefined, LONG);

/** The emails that can be turned off, and whether any are sent at all. `week` is missing while there is no weekly email. */
export type MyEmails = { reminders: boolean; week?: boolean; counts: boolean; is_on: boolean };

export const getMyEmails = () => apiGet<MyEmails>("/me/emails");

export const updateMyEmails = (change: Partial<Omit<MyEmails, "is_on">>) =>
  apiPatch<MyEmails>("/me/emails", change);
