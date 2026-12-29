import type { ListedEvent } from "../event";
import { apiGet } from "./api";

/** The words of their descriptions, each once. */
type WithWords = { words: string };

/** What there is to search in, besides the names of courses. */
export type SearchIndex = {
  /** Clubs, and groups such as "Athletics". */
  hosts: (WithWords & { id: number; name: string; logo: string | null; tags: string[] })[];
  /** The next date of each, soonest first. */
  events: (WithWords & ListedEvent)[];
};

export const fetchSearchIndex = () => apiGet<SearchIndex>("/search");
