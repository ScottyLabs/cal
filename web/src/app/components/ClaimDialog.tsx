"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { type Refusal, refusal, sendClaim } from "../utils/api/claims";
import { coursePath } from "../utils/api/organizations";
import type { HostKind } from "../utils/types";
import Modal from "./Modal";
import Button from "./ui/Button";
import Field, { inputClass } from "./ui/Field";

type Props = {
  /** Who to run. Without it, the dialog adds a club. */
  host?: { org_id: number; name: string; kind: HostKind };
  /** What the club to add may be called. */
  suggestion?: string;
  /** Gets the name of the host. */
  onSent: (name: string) => void;
  onClose: () => void;
};

/** Asks to run a course or club, or to add a club. */
export default function ClaimDialog({ host, suggestion = "", onSent, onClose }: Props) {
  const [name, setName] = useState(suggestion);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<Refusal | null>(null);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setRefused(null);
    try {
      await sendClaim(host ? { org_id: host.org_id, note } : { name, kind: "club", note });
      onSent(host?.name ?? name.trim());
      onClose();
    } catch (err) {
      setRefused(refusal(err, "Could not send. Try again."));
      setSending(false);
    }
  };

  return (
    <Modal
      show
      onClose={onClose}
      title={host ? `Run ${host.name}` : "Add a club"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            form="claim"
            variant="primary"
            disabled={!(host || name.trim()) || !note.trim() || sending}
          >
            Send
          </Button>
        </>
      }
    >
      <form id="claim" onSubmit={(e) => void send(e)} className="space-y-4 text-sm">
        {!host && (
          <Field label="Name of the club">
            {(control) => (
              <input
                {...control}
                autoFocus
                autoComplete="off"
                maxLength={200}
                className={inputClass}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
        )}
        <Field label="Your role">
          {(control) => (
            <input
              {...control}
              autoFocus={!!host}
              autoComplete="off"
              maxLength={500}
              placeholder={host?.kind === "course" ? "Teaching assistant" : "President"}
              className={inputClass}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
        </Field>
        <p className="text-muted">
          {host
            ? "We check your name, email and role. Then you can add its events."
            : "We check your name, email and role. Then the club is listed, and you can add its events."}
        </p>
        {refused && (
          <p role="alert" className="text-danger-text">
            {refused.error}
            {refused.org && (
              <>
                {". "}
                <Link
                  href={
                    refused.org.type === "COURSE"
                      ? coursePath(refused.org.name)
                      : `/clubs/${refused.org.id}`
                  }
                  className="underline underline-offset-2"
                  onClick={onClose}
                >
                  Open its page
                </Link>
              </>
            )}
          </p>
        )}
      </form>
    </Modal>
  );
}
