import { useCalendar } from "~/context/CalendarContext";
import type { ClassSection } from "../utils/types";
import { weekWith } from "../utils/sections";

/** Moves the calendar to the first week with these classes, unless the week in view has some. */
export function useShowClasses() {
  const { day, goTo } = useCalendar();
  return (sections: ClassSection[]) => {
    const week = weekWith(sections, day);
    if (week) goTo(week);
  };
}
