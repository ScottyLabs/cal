"use client";

import { useState } from "react";
import Link from "next/link";
import { changed } from "../data/store";
import { refusal, sendClaim } from "../utils/api/claims";
import { coursePath } from "../utils/api/organizations";
import type { HostKind } from "../utils/types";
import FormModal from "./FormModal";
import Field, { inputClass } from "./ui/Field";
import { textLink } from "./ui/links";

type Props = {
  /** Who to run. Without it, the dialog adds a club. */
  host?: { org_id: number; name: string; kind: HostKind; managed?: boolean };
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

  const explain = (failure: unknown) => {
    const { error, org } = refusal(failure, "Couldn't send your request. Try again.");
    if (!org) return error;
    return (
      <>
        {error}.{" "}
        <Link
          href={org.type === "COURSE" ? coursePath(org.name) : `/clubs/${org.id}`}
          className={textLink}
          onClick={onClose}
        >
          View page
        </Link>
      </>
    );
  };

  return (
    <FormModal
      title={host ? `Request to manage ${host.name}` : "Add a club"}
      submit="Send request"
      disabled={!(host || name.trim()) || !note.trim()}
      onFail={explain}
      onClose={onClose}
      onSubmit={async () => {
        await sendClaim(host ? { org_id: host.org_id, note } : { name, kind: "club", note });
        void changed("host/", "course/", "requests/");
        onSent(host?.name ?? name.trim());
      }}
    >
      {!host && (
        <Field label="Club name">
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
        {host?.managed &&
          "The people who manage it now will get your request. If nobody answers in two weeks, the CMU Cal team will. "}
        {host
          ? "Once your request is approved, you can add events and other people."
          : "We'll review the club before listing it. Once approved, you can add events."}
      </p>
    </FormModal>
  );
}
