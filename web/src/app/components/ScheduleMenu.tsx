"use client";

import { useEffect, useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { FiCheck, FiChevronDown } from "react-icons/fi";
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
import { buttonClass } from "./ui/Button";
import Field, { inputClass } from "./ui/Field";
import { MenuDivider, MenuItem, MenuItems } from "./ui/Menu";
import { Skeleton } from "./ui/States";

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
      onFail={() => `Could not ${action} the schedule. Try again.`}
      onSubmit={() => onSubmit(name.trim())}
      onClose={onClose}
    >
      {isDeleting ? (
        <p>Its courses and clubs go with it. Events you go to stay.</p>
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

const TRIGGER = `${buttonClass({ variant: "quiet" })} -ml-3.5 min-w-0 !flex-shrink max-md:ml-0 max-md:!px-2`;

/** Switches between the person's schedules, and creates, renames, exports and deletes them. */
export default function ScheduleMenu() {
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
      toast({ message: "Could not export the schedule. Try again." });
    }
  };

  let trigger = (
    <span className={TRIGGER}>
      <Skeleton className="h-3.5 w-20" />
    </span>
  );
  if (failed) {
    trigger = (
      <button type="button" onClick={() => void load()} className={TRIGGER}>
        Reload schedules
      </button>
    );
  } else if (schedules?.length === 0) {
    trigger = (
      <button type="button" onClick={() => setAction("create")} className={TRIGGER}>
        New schedule
      </button>
    );
  } else if (schedules) {
    trigger = (
      <Menu>
        <MenuButton
          aria-label={current ? `Schedule: ${current.name}` : undefined}
          className={TRIGGER}
        >
          <span className="truncate">{current?.name ?? "Choose schedule"}</span>
          <FiChevronDown aria-hidden size={15} className="flex-shrink-0" />
        </MenuButton>
        <MenuItems align="start">
          <div className="w-56">
            {schedules.map((schedule) => (
              <MenuItem key={schedule.id} onClick={() => setCurrentScheduleId(schedule.id)}>
                <span className="min-w-0 flex-1 truncate">{schedule.name}</span>
                {schedule === current && <FiCheck aria-label="selected" size={15} />}
              </MenuItem>
            ))}
            <MenuItem onClick={() => setAction("create")}>New schedule</MenuItem>
            {current && (
              <>
                <MenuDivider />
                <MenuItem onClick={() => setAction("rename")}>Rename</MenuItem>
                <MenuItem onClick={() => void exportCurrent()}>Export .ics file</MenuItem>
                <MenuItem danger onClick={() => setAction("delete")}>
                  Delete
                </MenuItem>
              </>
            )}
          </div>
        </MenuItems>
      </Menu>
    );
  }

  return (
    <>
      {trigger}
      {action && (
        <ActionDialog
          key={action}
          action={action}
          scheduleName={current?.name ?? ""}
          onSubmit={submit}
          onClose={() => setAction(null)}
        />
      )}
    </>
  );
}
