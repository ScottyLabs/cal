import { useRef, useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useToast } from "~/context/ToastContext";
import { chooseSection } from "../utils/api/schedules";
import { isLecture } from "../utils/sections";

type Pick = { semester: string; section: string | null };

/** Chooses the sections of a course, each for its whole semester. A section of null means the course is not taken then. */
export function useChooseSection(orgId: number) {
  const { courses, currentScheduleId, loading, failed, reloadSchedule } = useSchedule();
  const { isSignedIn, signIn } = useAuth();
  const toast = useToast();
  const [unsaved, setUnsaved] = useState<Pick[]>([]);
  // One after the other: a lecture and a recitation are often chosen within a second.
  const saving = useRef(Promise.resolve());

  const choose = (semester: string, section: string | null) => {
    if (!isSignedIn) return signIn();
    if (loading || failed) return;
    // Someone who deleted their last schedule needs a new one first.
    if (!currentScheduleId || currentScheduleId < 0) {
      window.dispatchEvent(new Event("createSchedule"));
      return;
    }
    const pick = { semester, section };
    setUnsaved((prev) => [...prev, pick]);
    saving.current = saving.current.then(async () => {
      try {
        await chooseSection(currentScheduleId, orgId, semester, section);
        await reloadSchedule();
      } catch (error) {
        console.error("Failed to save the section", error);
        toast({
          message: "Could not save your section",
          action: { label: "Try again", onClick: () => choose(semester, section) },
        });
      }
      setUnsaved((prev) => prev.filter((other) => other !== pick));
    });
  };

  /** The sections chosen in a semester, with what is still being saved. */
  const chosenIn = (semester: string) => {
    const saved = courses
      .find((course) => course.org_id === orgId)
      ?.terms.find((term) => term.semester === semester)?.chosen;
    return unsaved
      .filter((pick) => pick.semester === semester)
      .reduce<string[]>(
        (chosen, { section }) =>
          section === null
            ? []
            : [...chosen.filter((name) => isLecture(name) !== isLecture(section)), section],
        saved ?? [],
      );
  };

  return { choose, chosenIn };
}
