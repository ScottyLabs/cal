import type { AxiosError } from "axios";

export const LAST_ADMIN =
  "Every page needs at least one admin with full access. Make someone else an admin first.";

/** Thrown with the sentence to show. */
export class Rejected extends Error {}

/** Says why a request failed and what to do about it. `otherwise` is for failures that trying again may fix. */
export const failure = (otherwise: string) => (error: unknown) => {
  if (error instanceof Rejected) return error.message;
  const { response, message } = error as AxiosError<{ error: string }>;
  // The api helpers only keep the status, at the start of the message.
  const status = response?.status ?? Number.parseInt(message, 10);
  if (Number.isNaN(status)) {
    return "Couldn't connect. Check your internet and try again.";
  }
  if (status === 403) return "You no longer have access. Ask an admin of this page.";
  if (status === 404) return "This was already removed. Refresh the page.";
  if (status === 409) return LAST_ADMIN;
  // Only a refused calendar link gets here with its response, which says what is wrong with the link.
  if (status === 400 && response) return response.data.error;
  return otherwise;
};
