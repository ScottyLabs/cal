import type { Walks } from "../walk";
import { apiGet } from "./api";

export type FoundPlace = {
  /** "DH-1212", "DH", or a word of our own for a place outdoors. */
  code: string;
  /** What an event there says: "DH 1212". */
  text: string;
  /** "Doherty Hall, floor 1" */
  detail: string;
  /** The code of its building. */
  building: string | null;
};

/** Buildings, rooms and lawns that fit what someone types, best first. */
export const fetchPlaces = (q: string, signal: AbortSignal) =>
  apiGet<FoundPlace[]>("/places", { params: { q }, signal });

export const fetchWalks = () => apiGet<Walks>("/walks");
