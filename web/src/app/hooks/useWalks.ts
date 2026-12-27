import { LIST, useData } from "../data/useData";
import { fetchWalks } from "../utils/api/places";
import type { Walks } from "../utils/walk";

const NONE: Walks = {};

/** How far it is between buildings, for someone who has somewhere to walk from. Until that is known, and when it fails, nothing is far. */
export const useWalks = (isNeeded: boolean) =>
  useData(isNeeded ? "all/walks" : "", fetchWalks, LIST).data ?? NONE;
