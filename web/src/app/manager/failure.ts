import type { AxiosError } from "axios";

export const LAST_ADMIN =
  "There has to be one admin with access to all of it. Give someone else that first.";

/** Thrown with the sentence to show. */
export class Rejected extends Error {}

/** Says why a request failed and what to do about it. `otherwise` is for failures that trying again may fix. */
export const failure = (otherwise: string) => (error: unknown) => {
  if (error instanceof Rejected) return error.message;
  const { response, message } = error as AxiosError<{ error: string }>;
  // The api helpers only keep the status, at the start of the message.
  const status = response?.status ?? Number.parseInt(message, 10);
  if (Number.isNaN(status)) {
    return "CMU Cal could not be reached. Check your connection, then try again.";
  }
  if (status === 403) return "You no longer have access to do this. Ask one of its admins.";
  if (status === 404) return "Someone else already removed this. Reload the page.";
  if (status === 409) return LAST_ADMIN;
  // Only a refused calendar link gets here with its response, which says what is wrong with the link.
  if (status === 400 && response) return response.data.error;
  return otherwise;
};
