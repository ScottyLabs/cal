"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "~/context/AuthContext";
import { useSchedule } from "~/context/ScheduleContext";
import { createFirstSchedule, getTerm } from "../utils/api/schedules";
import { startSetup } from "../utils/setup";

/** Gives a new user a schedule named after the term, and starts their setup. Shows nothing. */
export default function FirstSchedule() {
  const { user } = useAuth();
  const { currentScheduleId, loading, failed, setCurrentScheduleId } = useSchedule();
  const creating = useRef(false);
  const needed = !loading && !failed && currentScheduleId === null;

  useEffect(() => {
    if (!needed || !user || creating.current) return;
    creating.current = true;
    getTerm()
      .then(({ name }) => createFirstSchedule(name))
      .then(({ id }) => {
        startSetup(user.sub);
        setCurrentScheduleId(id);
      })
      .catch((error) => {
        console.error("Failed to create the first schedule", error);
        // The schedule menu then offers to create one by hand.
        setCurrentScheduleId(-1);
      });
  }, [needed, user, setCurrentScheduleId]);

  return null;
}
