"use client";

import { useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { useResource } from "../hooks/useResource";
import { listSchedules } from "../utils/api/schedules";
import SubscribeDialog from "./SubscribeDialog";

/** The semesters of the person, and their schedule in another calendar app. */
export function useSchedules() {
  const { currentScheduleId, term, setCurrentScheduleId } = useSchedule();
  // Again when there is a new one.
  const { data: semesters = [] } = useResource(listSchedules, String(currentScheduleId));
  const [isSubscribing, setIsSubscribing] = useState(false);
  // Other apps get the newest, and by themselves the next one.
  const newest = semesters[0]?.id ?? currentScheduleId;

  return {
    /** The semester that is shown, once it is known. */
    term,
    semesters,
    currentId: currentScheduleId,
    choose: setCurrentScheduleId,
    subscribe: () => setIsSubscribing(true),
    dialog: isSubscribing && newest && (
      <SubscribeDialog scheduleId={newest} onClose={() => setIsSubscribing(false)} />
    ),
  };
}
