"use client";

import { useEffect, useRef, useState } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useSchedule } from "~/context/ScheduleContext";
import { useData } from "../data/useData";
import { listSchedules } from "../utils/api/schedules";
import { campusNow } from "../utils/clock";
import { dayKey, fromKey } from "../utils/days";
import { firstDayOf, startOfTerm } from "../utils/sections";
import SubscribeDialog from "./SubscribeDialog";

/** The semesters of the person, and their schedule in another calendar app. */
export function useSchedules(onConnectGoogle: () => void) {
  const { currentScheduleId, chosenId, term, courses, loading, setChosenId } = useSchedule();
  const { day, goTo } = useCalendar();
  // That of a new semester is made when it is first asked for.
  const key = currentScheduleId ? "me/schedules" : "";
  const { data: semesters = [] } = useData(key, listSchedules);
  const [isSubscribing, setIsSubscribing] = useState(false);
  // Other apps get the newest, and by themselves the next one.
  const newest = semesters[0]?.id ?? currentScheduleId;

  // The calendar goes where that semester was, first about, and once its classes are there to their first week.
  const isNew = useRef(false);
  const choose = (id: number) => {
    const term = semesters.find((semester) => semester.id === id)!.name;
    const isThis = id === newest;
    isNew.current = !isThis;
    setChosenId(isThis ? null : id);
    goTo(isThis ? campusNow() : startOfTerm(term));
  };
  useEffect(() => {
    if (!isNew.current || loading) return;
    isNew.current = false;
    const first = firstDayOf(courses);
    if (first) goTo(fromKey(first));
  }, [courses, loading, goTo]);

  // Nobody is free today because the classes of last fall are over.
  const isBack = chosenId !== null && day === dayKey(campusNow());
  useEffect(() => {
    if (isBack) setChosenId(null);
  }, [isBack, setChosenId]);

  return {
    /** The semester that is shown, once it is known. */
    term,
    semesters,
    currentId: currentScheduleId,
    choose,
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
