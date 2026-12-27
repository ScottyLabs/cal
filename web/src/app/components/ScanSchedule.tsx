import { useSchedule } from "~/context/ScheduleContext";
import { scanSchedule } from "../utils/api/schedules";
import ScanButton from "./ScanButton";

const count = (courses: string[]) =>
  `${courses.length} ${courses.length === 1 ? "course" : "courses"}`;

/** Adds all courses at once, from a screenshot of the person's schedule. */
export default function ScanSchedule() {
  const { currentScheduleId, reloadSchedule } = useSchedule();
  if (!currentScheduleId || currentScheduleId < 0) return null;

  const scan = async (jpeg: Blob) => {
    const { added, missing } = await scanSchedule(currentScheduleId, jpeg);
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
        label="Screenshot of your schedule"
        scan={scan}
        reasons={{ 409: null, 422: "Couldn't find any courses in this picture." }}
        otherwise="Couldn't scan your schedule. Try again."
      >
        Scan your schedule
      </ScanButton>
    </div>
  );
}
