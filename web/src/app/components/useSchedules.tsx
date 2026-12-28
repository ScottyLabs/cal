"use client";

import { useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { useData } from "../data/useData";
import { listSchedules } from "../utils/api/schedules";
import SubscribeDialog from "./SubscribeDialog";

/** The semesters of the person, and their schedule in another calendar app. */
export function useSchedules(onConnectGoogle: () => void) {
  const { currentScheduleId, term, setCurrentScheduleId } = useSchedule();
  // That of a new semester is made when it is first asked for.
  const key = currentScheduleId ? "me/schedules" : "";
  const { data: semesters = [] } = useData(key, listSchedules);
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
      <SubscribeDialog
        scheduleId={newest}
        onConnectGoogle={onConnectGoogle}
        onClose={() => setIsSubscribing(false)}
      />
    ),
  };
}
