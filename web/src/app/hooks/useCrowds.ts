import { useData } from "../data/useData";
import { fetchCrowds } from "../utils/api/calendar";

const MINUTE = 60_000;
/** As long as the server keeps it. */
const A_WHILE = { fresh: 5 * MINUTE, every: 10 * MINUTE, isPlain: true };

/** What lists say about who goes. Nothing until it is there, or when it cannot be had: no list waits for it. */
export const useCrowds = () => useData("crowds", fetchCrowds, A_WHILE).data;
