"use client";

import { useState } from "react";
import { useResource } from "../hooks/useResource";
import { getMyEmails, type MyEmails, updateMyEmails } from "../utils/api/users";
import Modal from "./Modal";
import { LoadError, Skeleton } from "./ui/States";
import Switch from "./ui/Switch";

const load = () => getMyEmails();

const KINDS = {
  week: {
    title: "Weekly email",
    about: "Your week and what's new from your clubs, every Sunday evening",
  },
  reminders: {
    title: "Event reminders",
    about: "The evening before events you're going to",
  },
  counts: {
    title: "Sign-ups for your events",
    about: "How many people are coming, the evening before",
  },
};
const NAMES = ["week", "reminders", "counts"] as const;

/** Which emails the person gets. A change is saved at once. */
export function useMyEmails() {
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
  return { emails: data && { ...data, ...changed }, error, retry, change, hasFailed };
}

type SwitchesProps = { names?: readonly (typeof NAMES)[number][] } & Pick<
  ReturnType<typeof useMyEmails>,
  "emails" | "change" | "hasFailed"
>;

/** Those of `names` that are sent. */
export function EmailSwitches({ names = NAMES, emails, change, hasFailed }: SwitchesProps) {
  return (
    <>
      <div className="divide-y divide-line">
        {names
          .filter((name) => emails?.[name] !== undefined)
          .map((name) => (
            <div key={name} className="py-1.5">
              <Switch
                label={
                  <span>
                    <b className="block font-semibold">{KINDS[name].title}</b>
                    <span className="block text-13 text-muted">{KINDS[name].about}</span>
                  </span>
                }
                checked={!!emails?.[name]}
                onChange={(on) => void change({ [name]: on })}
              />
            </div>
          ))}
      </div>
      {hasFailed && (
        <p role="alert" className="mt-2 text-now">
          Couldn't save your change. Try again.
        </p>
      )}
    </>
  );
}

/** Which emails the person gets, besides those about something they signed up for. */
export default function EmailSettings({ onClose }: { onClose: () => void }) {
  const mine = useMyEmails();
  return (
    <Modal show title="Email" onClose={onClose}>
      {mine.error && <LoadError onRetry={mine.retry}>Couldn't load your settings.</LoadError>}
      {!mine.emails && !mine.error && <Skeleton className="h-24 w-full" />}
      <EmailSwitches {...mine} />
      <p className="mt-3 text-muted">
        You'll also get an email if an event you're going to is moved or canceled, unless you've
        already seen the update here.
      </p>
    </Modal>
  );
}
