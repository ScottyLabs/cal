import { apiGet, apiPost } from "./api";

export interface Feedback {
  id: number;
  message: string;
  /** The page it was sent from, or the event it is about. */
  page: string;
  sent: string;
  name: string;
  email: string;
}

/** What nobody has dealt with, newest first. Only for site admins. */
export const getFeedback = () => apiGet<Feedback[]>("/feedback");

export const finishFeedback = (id: number) => apiPost(`/feedback/${id}/done`, {});
