import { LIST, useData } from "../data/useData";
import { getClubDirectory } from "../utils/api/organizations";

/** Every club, those with something scheduled first. */
export function useClubs() {
  const { data: clubs, error, retry } = useData("all/clubs", getClubDirectory, LIST);
  return { clubs, failed: !!error, retry };
}
