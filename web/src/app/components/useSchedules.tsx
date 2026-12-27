"use client";

import { type ReactNode, useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { useResource } from "../hooks/useResource";
import { listSchedules } from "../utils/api/schedules";
import SubscribeDialog from "./SubscribeDialog";
import Icon from "./ui/Icon";
import { MenuDivider, MenuItem } from "./ui/Menu";

export type Schedules = {
  /** The semester that is shown, once it is known. */
  term?: string;
  /** To look at another semester, and to have the schedule somewhere else. */
  items: ReactNode;
  dialog: ReactNode;
  subscribe: () => void;
};

export function useSchedules(): Schedules {
  const { currentScheduleId, term, setCurrentScheduleId } = useSchedule();
  // Again when there is a new one.
  const { data: semesters = [] } = useResource(listSchedules, String(currentScheduleId));
  const [isSubscribing, setIsSubscribing] = useState(false);
  // Other apps get the newest, and by themselves the next one.
  const newest = semesters[0]?.id ?? currentScheduleId;

  return {
    term,
    subscribe: () => setIsSubscribing(true),
    items: (
      <>
        {semesters.length > 1 && (
          <>
            {semesters.map(({ id, name }) => (
              <MenuItem key={id} onClick={() => setCurrentScheduleId(id)}>
                <span className="min-w-0 flex-1 truncate">{name}</span>
                {id === currentScheduleId && (
                  <>
                    <Icon name="check" />
                    <span className="sr-only">, selected</span>
                  </>
                )}
              </MenuItem>
            ))}
            <MenuDivider />
          </>
        )}
        <MenuItem onClick={() => setIsSubscribing(true)}>Add to another calendar</MenuItem>
        <MenuItem href="/week">Share your week</MenuItem>
      </>
    ),
    dialog: isSubscribing && newest && (
      <SubscribeDialog scheduleId={newest} onClose={() => setIsSubscribing(false)} />
    ),
  };
}
