import { statusOf } from "../../utils/api/api";

export const LAST_ADMIN =
  "Every page needs at least one admin with full access. Make someone else an admin first.";

/** Thrown with the sentence to show. */
export class Rejected extends Error {}

/** Says why a request failed and what to do about it. `otherwise` is for failures that trying again may fix. */
export const failure = (otherwise: string) => (error: unknown) => {
  if (error instanceof Rejected) return error.message;
  const status = statusOf(error);
  if (!status) {
    return "Couldn't connect. Check your internet and try again.";
  }
  if (status === 403) return "You no longer have access. Ask an admin of this page.";
  if (status === 404) return "This was already removed. Refresh the page.";
  if (status === 409) return LAST_ADMIN;
  return otherwise;
};
