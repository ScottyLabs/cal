import { useSchedule } from "~/context/ScheduleContext";
import { scanSchedule } from "../utils/api/schedules";
import ScanButton from "./ScanButton";

const count = (courses: string[]) =>
  `${courses.length} ${courses.length === 1 ? "course" : "courses"}`;

/** Adds all courses at once, from a screenshot or a PDF of the person's schedule. */
export default function ScanSchedule() {
  const { currentScheduleId, reloadSchedule } = useSchedule();
  if (!currentScheduleId) return null;

  const scan = async (file: Blob) => {
    const { added, missing } = await scanSchedule(currentScheduleId, file);
    await reloadSchedule();
    return [
      added.length > 0 && `Added ${count(added)}. Check your sections.`,
      missing.length > 0 && `Couldn't find ${missing.join(", ")} this semester.`,
    ]
      .filter(Boolean)
      .join(" ");
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <ScanButton
        label="Screenshot or PDF of your schedule"
        withPdf
        scan={scan}
        reasons={{ 409: null, 422: "Couldn't find any courses in this file." }}
        otherwise="Couldn't scan your schedule. Try again."
      >
        Scan your schedule
      </ScanButton>
    </div>
  );
}
