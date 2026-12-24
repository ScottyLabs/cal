"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import {
  createSchedule,
  deleteSchedule,
  listSchedules,
  renameSchedule,
  type ScheduleName,
} from "../utils/api/schedules";
import FormModal from "./FormModal";
import SubscribeDialog from "./SubscribeDialog";
import Field, { inputClass } from "./ui/Field";
import Icon from "./ui/Icon";
import { MenuDivider, MenuItem } from "./ui/Menu";

type Action = "create" | "rename" | "delete";

type ActionDialogProps = {
  action: Action;
  /** Of the schedule to rename or delete. */
  scheduleName: string;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
};

function ActionDialog({ action, scheduleName, onSubmit, onClose }: ActionDialogProps) {
  const [name, setName] = useState(action === "rename" ? scheduleName : "");
  const isDeleting = action === "delete";
  const { title, submit } = {
    create: { title: "New schedule", submit: "Create" },
    rename: { title: "Rename schedule", submit: "Rename" },
    delete: { title: `Delete ${scheduleName}?`, submit: "Delete" },
  }[action];

  return (
    <FormModal
      title={title}
      submit={submit}
      danger={isDeleting}
      disabled={!isDeleting && !name.trim()}
      onFail={() => `Couldn't ${action} the schedule. Try again.`}
      onSubmit={() => onSubmit(name.trim())}
      onClose={onClose}
    >
      {isDeleting ? (
        <p>You'll unfollow its courses and clubs. Events you're going to stay on your calendar.</p>
      ) : (
        <Field label="Name">
          {(control) => (
            <input
              {...control}
              autoFocus
              autoComplete="off"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={(e) => e.target.select()}
              className={inputClass}
            />
          )}
        </Field>
      )}
    </FormModal>
  );
}

export type Schedules = {
  isLoading: boolean;
  /** Of the current one, if there is one. */
  name?: string;
  /** To switch between the person's schedules, and create, rename, subscribe to and delete them. */
  items: ReactNode;
  dialog: ReactNode;
  /** Offers to put the current one in another calendar app. */
  subscribe: () => void;
};

export function useSchedules(): Schedules {
  const { currentScheduleId, setCurrentScheduleId, loading } = useSchedule();
  const [schedules, setSchedules] = useState<ScheduleName[]>();
  const [failed, setFailed] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [isSubscribing, setIsSubscribing] = useState(false);

  // No schedule yet is null, and -1 once the last one is deleted.
  const currentId = Number(currentScheduleId ?? -1);
  const current = schedules?.find((schedule) => schedule.id === currentId);

  const load = async () => {
    setFailed(false);
    try {
      setSchedules(await listSchedules());
    } catch (err) {
      console.error("Failed to load schedules:", err);
      setFailed(true);
    }
  };

  // Also when first-run setup has just created the current schedule.
  useEffect(() => {
    if (!loading && !current && !(schedules && currentId === -1)) void load();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only when the schedule changes, not after each load
  }, [loading, currentId]);

  useEffect(() => {
    const open = () => setAction("create");
    window.addEventListener("createSchedule", open);
    return () => window.removeEventListener("createSchedule", open);
  }, []);

  const submit = async (name: string) => {
    if (action === "create") {
      const created = await createSchedule(name);
      setSchedules(schedules && [...schedules, created]);
      setCurrentScheduleId(created.id);
    } else if (action === "rename") {
      await renameSchedule(currentId, name);
      setSchedules(schedules?.map((s) => (s.id === currentId ? { ...s, name } : s)));
    } else {
      await deleteSchedule(currentId);
      const others = schedules?.filter((s) => s.id !== currentId);
      setSchedules(others);
      setCurrentScheduleId(others?.[0]?.id ?? -1);
    }
  };

  return {
    subscribe: () => setIsSubscribing(true),
    isLoading: !schedules && !failed,
    name: current?.name,
    items: failed ? (
      <MenuItem onClick={() => void load()}>Reload schedules</MenuItem>
    ) : (
      <>
        {schedules?.map((schedule) => (
          <MenuItem key={schedule.id} onClick={() => setCurrentScheduleId(schedule.id)}>
            <span className="min-w-0 flex-1 truncate">{schedule.name}</span>
            {schedule === current && (
              <>
                <Icon name="check" />
                <span className="sr-only">, selected</span>
              </>
            )}
          </MenuItem>
        ))}
        <MenuItem onClick={() => setAction("create")}>New schedule</MenuItem>
        {current && (
          <>
            <MenuDivider />
            <MenuItem onClick={() => setAction("rename")}>Rename schedule</MenuItem>
            <MenuItem onClick={() => setIsSubscribing(true)}>Add to your calendar</MenuItem>
            <MenuItem danger onClick={() => setAction("delete")}>
              Delete schedule
            </MenuItem>
          </>
        )}
      </>
    ),
    dialog:
      isSubscribing && current ? (
        <SubscribeDialog schedule={current} onClose={() => setIsSubscribing(false)} />
      ) : (
        action && (
          <ActionDialog
            key={action}
            action={action}
            scheduleName={current?.name ?? ""}
            onSubmit={submit}
            onClose={() => setAction(null)}
          />
        )
      ),
  };
}
