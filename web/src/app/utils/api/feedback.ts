import { apiGet, apiPost } from "./api";

interface Feedback {
  id: number;
  message: string;
  /** The page it was sent from, or the event it is about. */
  page: string;
  /** Someone says that an event is inappropriate or unsafe. Its hosts were not told. */
  is_unsafe: boolean;
  sent: string;
  name: string;
  email: string;
}

/** What nobody has dealt with, first what is unsafe. Only for site admins. */
export const getFeedback = () => apiGet<Feedback[]>("/feedback");

export const finishFeedback = (id: number) => apiPost(`/feedback/${id}/done`, {});
