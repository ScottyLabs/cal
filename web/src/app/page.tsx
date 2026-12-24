"use client";

import Calendar from "@components/calendar/Calendar";
import Setup from "@components/Setup";
import { useIsMobile } from "./hooks/useIsMobile";
import { useSetupStep } from "./utils/setup";

export default function CalendarPage() {
  const step = useSetupStep();
  const isMobile = useIsMobile();
  return isMobile && step ? <Setup step={step} /> : <Calendar />;
}
