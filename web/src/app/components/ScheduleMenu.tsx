"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { FiCalendar, FiCheck, FiChevronDown, FiPlus } from "react-icons/fi";

import { useToast } from "~/context/ToastContext";
import { useSchedule } from "~/context/ScheduleContext";
import {
  createSchedule,
  deleteSchedule,
  exportSchedule,
  listSchedules,
  renameSchedule,
  type ScheduleName,
} from "../utils/api/schedules";
import Button, { buttonClass } from "./ui/Button";
import Field, { inputClass } from "./ui/Field";
import { MenuItem, MenuItems } from "./ui/Menu";
import { Skeleton } from "./ui/States";

type Action = "create" | "rename" | "delete";

const LABELS = {
  create: { title: "New schedule", submit: "Create" },
  rename: { title: "Rename schedule", submit: "Rename" },
  delete: { title: "Delete schedule", submit: "Delete" },
};

type ActionPanelProps = {
  action: Action;
  /** Of the schedule to rename or delete. */
  scheduleName: string;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
};

function ActionPanel({ action, scheduleName, onSubmit, onClose }: ActionPanelProps) {
  const [name, setName] = useState(action === "rename" ? scheduleName : "");
  const [status, setStatus] = useState<"editing" | "sending" | "failed">("editing");
  const form = useRef<HTMLFormElement>(null);
  const { title, submit } = LABELS[action];
  const sending = status === "sending";
  const error = status === "failed" ? `Could not ${action} the schedule. Try again.` : null;

  useEffect(() => {
    if (sending) return;
    const closeOutside = (e: PointerEvent) => {
      if (!form.current?.contains(e.target as Node)) onClose();
    };
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [sending, onClose]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setStatus("sending");
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (err) {
      console.error("Failed to save the schedule:", action, err);
      setStatus("failed");
    }
  };

  return (
    <form
      ref={form}
      role="dialog"
      aria-label={title}
      onSubmit={(e) => void send(e)}
      className="absolute left-0 top-full z-50 mt-1.5 w-72 rounded-xl border border-line bg-raised p-4 shadow-float max-md:fixed max-md:inset-x-4 max-md:top-14 max-md:w-auto"
    >
      {action === "delete" ? (
        <>
          <p className="break-words text-sm font-medium">Delete {scheduleName}?</p>
          <p className="mt-1 text-sm text-muted">
            Its courses and clubs go with it. Events you go to stay.
          </p>
          {error && (
            <p role="alert" className="mt-2 text-[13px] text-danger-text">
              {error}
            </p>
          )}
        </>
      ) : (
        <Field label={title} error={error}>
          {(control) => (
            <input
              {...control}
              autoFocus
              autoComplete="off"
              placeholder="Name"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={(e) => e.target.select()}
              className={inputClass}
            />
          )}
        </Field>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <Button size="sm" autoFocus={action === "delete"} onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          variant={action === "delete" ? "danger" : "primary"}
          disabled={sending || (action !== "delete" && !name.trim())}
        >
          {submit}
        </Button>
      </div>
    </form>
  );
}

function download(file: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** Switches between the user's schedules, and creates, renames, exports and deletes them. */
export default function ScheduleMenu() {
  const { currentScheduleId, setCurrentScheduleId, loading } = useSchedule();
  const toast = useToast();
  const [schedules, setSchedules] = useState<ScheduleName[]>();
  const [failed, setFailed] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const container = useRef<HTMLDivElement>(null);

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

  const close = () => {
    setAction(null);
    container.current?.querySelector("button")?.focus();
  };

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

  const trigger = `${buttonClass({ variant: "outline" })} min-w-0 max-w-44 !flex-shrink max-md:h-10 max-md:max-w-44`;

  return (
    <div ref={container} className="relative flex min-w-0">
      {failed ? (
        <Button variant="outline" onClick={() => void load()}>
          Reload schedules
        </Button>
      ) : !schedules ? (
        <div className={trigger}>
          <Skeleton className="h-4 w-20" />
        </div>
      ) : schedules.length === 0 ? (
        <button type="button" onClick={() => setAction("create")} className={trigger}>
          <FiPlus aria-hidden size={16} />
          New schedule
        </button>
      ) : (
        <Menu>
          <MenuButton
            aria-label={current ? `Schedule: ${current.name}` : undefined}
            className={trigger}
          >
            <FiCalendar aria-hidden size={16} className="flex-shrink-0 text-muted" />
            <span className="truncate">{current?.name ?? "Choose schedule"}</span>
            <FiChevronDown aria-hidden size={16} className="flex-shrink-0 text-muted" />
          </MenuButton>
          <MenuItems align="start">
            <div className="w-56">
              {schedules.map((schedule) => (
                <MenuItem key={schedule.id} onClick={() => setCurrentScheduleId(schedule.id)}>
                  <span className="min-w-0 flex-1 truncate">{schedule.name}</span>
                  {schedule === current && <FiCheck aria-label="selected" size={16} />}
                </MenuItem>
              ))}
              <MenuItem onClick={() => setAction("create")}>
                <FiPlus aria-hidden size={16} />
                New schedule
              </MenuItem>
              {current && (
                <>
                  <div className="my-1 border-t border-line" />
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
      )}
      {action && (
        <ActionPanel
          key={action}
          action={action}
          scheduleName={current?.name ?? ""}
          onSubmit={submit}
          onClose={close}
        />
      )}
    </div>
  );
}
