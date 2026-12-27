"use client";

import { useState } from "react";
import { useResource } from "../hooks/useResource";
import { getMyEmails, type MyEmails, updateMyEmails } from "../utils/api/users";
import Modal from "./Modal";
import { LoadError, Skeleton } from "./ui/States";
import Switch from "./ui/Switch";

const load = () => getMyEmails();

const KINDS = [
  {
    name: "reminders",
    title: "Tomorrow's events",
    about: "The evening before, what you're going to",
  },
  {
    name: "counts",
    title: "Sign-ups for events you host",
    about: "The evening before, how many people are coming",
  },
] as const;

/** Which emails the person gets, besides those about something they signed up for. Each switch is saved at once. */
export default function EmailSettings({ onClose }: { onClose: () => void }) {
  const { data, error, retry } = useResource(load, "emails");
  const [changed, setChanged] = useState<Partial<MyEmails>>({});
  const [hasFailed, setHasFailed] = useState(false);

  const change = async (next: Partial<MyEmails>) => {
    const before = changed;
    setChanged({ ...before, ...next });
    setHasFailed(false);
    try {
      await updateMyEmails(next);
    } catch (reason) {
      console.error("Failed to save the emails", reason);
      setChanged(before);
      setHasFailed(true);
    }
  };

  const emails = data && { ...data, ...changed };
  return (
    <Modal show title="Email" onClose={onClose}>
      {error && <LoadError onRetry={retry}>Couldn't load your settings.</LoadError>}
      {!emails && !error && <Skeleton className="h-24 w-full" />}
      {emails && (
        <div className="divide-y divide-line">
          {KINDS.map(({ name, title, about }) => (
            <div key={name} className="py-1.5">
              <Switch
                label={
                  <span>
                    <b className="block font-semibold">{title}</b>
                    <span className="block text-13 text-muted">{about}</span>
                  </span>
                }
                checked={emails[name]}
                onChange={(on) => void change({ [name]: on })}
              />
            </div>
          ))}
        </div>
      )}
      {hasFailed && (
        <p role="alert" className="mt-2 text-now">
          Couldn't save your change. Try again.
        </p>
      )}
      <p className="mt-3 text-muted">
        You always get an email when something you're going to moves or is canceled.
      </p>
    </Modal>
  );
}
