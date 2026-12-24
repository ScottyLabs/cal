import { getClubDirectory } from "../utils/api/organizations";
import { useDirectory } from "./useDirectory";

/** Every club, those with something scheduled first. */
export function useClubs() {
  const { data: clubs, ...rest } = useDirectory("clubs", getClubDirectory);
  return { clubs, ...rest };
}
