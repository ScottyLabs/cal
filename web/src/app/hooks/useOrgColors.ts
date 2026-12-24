import { useMemo } from "react";
import { useUser } from "~/context/UserContext";
import { assignOrgColors } from "../utils/orgColors";

/** The color of every org in the current schedule, by org id. */
export function useOrgColors(): Map<number, string> {
  const { courses, clubs } = useUser();
  return useMemo(
    () => assignOrgColors([...courses, ...clubs].map((org) => org.org_id)),
    [courses, clubs],
  );
}
