import type { EventType } from "../../types/EventType";
import type { ListedEvent } from "../event";
import { apiGet } from "./api";

export type SearchResults = {
  courses: { id: number; number: string; name: string }[];
  clubs: {
    id: number;
    name: string;
    logo: string | null;
    next_event: Pick<
      EventType,
      "title" | "start_datetime" | "end_datetime" | "is_all_day" | "event_timezone"
    > | null;
  }[];
  events: ListedEvent[];
};

export const search = (term: string, signal: AbortSignal) =>
  apiGet<SearchResults>("/search/", { params: { term }, signal });
