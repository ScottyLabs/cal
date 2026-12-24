import { useState } from "react";
import { useToast } from "~/context/ToastContext";
import { chooseSection } from "../utils/api/schedules";

/** Saves the section of a course in a schedule, then calls `onChange`. A section of null means the course is not taken that semester. */
export function useChooseSection(
  scheduleId: number,
  orgId: number,
  onChange: () => void | Promise<void>,
) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  const choose = async (semester: string, section: string | null) => {
    setSaving(true);
    try {
      await chooseSection(scheduleId, orgId, semester, section);
      await onChange();
    } catch (error) {
      console.error("Failed to save the section", error);
      toast({
        message: "Could not save your section",
        action: { label: "Try again", onClick: () => void choose(semester, section) },
      });
    } finally {
      setSaving(false);
    }
  };

  return { choose, saving };
}
