import { useCallback } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { colorOfHost } from "../utils/orgColors";

/** The color of any course or club by its id. Those that are followed have different ones. */
export function useHostColor() {
  const { colors } = useSchedule();
  return useCallback((id: number) => colors.get(id) ?? colorOfHost(id), [colors]);
}
