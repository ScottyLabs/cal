"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useSchedule } from "~/context/ScheduleContext";
import { useToast } from "~/context/ToastContext";
import {
  createSchedule,
  deleteSchedule,
  exportSchedule,
  listSchedules,
  renameSchedule,
  type ScheduleName,
} from "../utils/api/schedules";
import FormModal from "./FormModal";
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

function download(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export type Schedules = {
  isLoading: boolean;
  /** Of the current one, if there is one. */
  name?: string;
  /** To switch between the person's schedules, and create, rename, export and delete them. */
  items: ReactNode;
  dialog: ReactNode;
};

export function useSchedules(): Schedules {
  const { currentScheduleId, setCurrentScheduleId, loading } = useSchedule();
  const toast = useToast();
  const [schedules, setSchedules] = useState<ScheduleName[]>();
  const [failed, setFailed] = useState(false);
  const [action, setAction] = useState<Action | null>(null);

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

  const exportCurrent = async () => {
    try {
      download(await exportSchedule(currentId), "cmucal.ics");
    } catch (err) {
      console.error("Failed to export schedule:", err);
      toast({ message: "Couldn't export the schedule. Try again." });
    }
  };

  return {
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
            <MenuItem onClick={() => void exportCurrent()}>Export as .ics</MenuItem>
            <MenuItem danger onClick={() => setAction("delete")}>
              Delete schedule
            </MenuItem>
          </>
        )}
      </>
    ),
    dialog: action && (
      <ActionDialog
        key={action}
        action={action}
        scheduleName={current?.name ?? ""}
        onSubmit={submit}
        onClose={() => setAction(null)}
      />
    ),
  };
}
