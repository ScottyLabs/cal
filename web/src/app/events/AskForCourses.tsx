import { useRouter } from "next/navigation";
import Button from "@components/ui/Button";
import { Empty } from "@components/ui/States";
import { useSchedule } from "~/context/ScheduleContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { askForCourses, useSetup } from "../utils/setup";

/** For someone of whom nobody knows yet when they are free. */
export default function AskForCourses() {
  const { courses } = useSchedule();
  const { go } = useSetup();
  const isPhone = useIsMobile();
  const router = useRouter();
  const what = courses.length > 0 ? "Choose your sections" : "Add your courses";
  const ask = () => {
    if (!isPhone) return go("add");
    // Without a place beside the list, they do it on the calendar.
    askForCourses("/");
    router.push("/");
  };
  return (
    <Empty action={<Button onClick={ask}>{what}</Button>}>
      {what} to see which events fit your schedule.
    </Empty>
  );
}
