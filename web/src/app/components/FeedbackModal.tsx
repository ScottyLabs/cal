"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useToast } from "~/context/ToastContext";
import { apiPost } from "../utils/api/api";
import FormModal from "./FormModal";
import Field, { inputClass } from "./ui/Field";
import { quietLink } from "./ui/links";

const MAX_LENGTH = 2000;

type Props = {
  title?: string;
  /** The event it is about, in place of the page, and who holds it if they hear of it. */
  about?: { event_id: number; day: string; key?: string | null; title: string; hosts?: string };
  onClose: () => void;
};

export default function FeedbackModal({ title = "Send feedback", about, onClose }: Props) {
  const page = usePathname();
  const toast = useToast();
  const [message, setMessage] = useState("");
  const tooLong = message.length > MAX_LENGTH;

  return (
    <FormModal
      title={title}
      submit="Send"
      disabled={!message.trim() || tooLong}
      onFail={() => `Couldn't send your ${about ? "report" : "feedback"}. Try again.`}
      onClose={onClose}
      onSubmit={async () => {
        const event = about && { event_id: about.event_id, day: about.day, key: about.key };
        const name = about && `event ${about.event_id}, ${about.title}, ${about.day}`;
        await apiPost("/feedback", { message, page: name ?? page, ...event });
        toast({ message: about ? "Report sent" : "Feedback sent" });
      }}
    >
      <Field
        label={about ? "What's wrong with this event?" : "What can we improve?"}
        error={tooLong ? `${message.length} / ${MAX_LENGTH} characters` : null}
      >
        {(control) => (
          <textarea
            {...control}
            autoFocus
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <p className="mt-3 text-muted">
        {about &&
          (about.hosts
            ? `This goes to ${about.hosts} without your name, and to the CMU Cal team with your name. `
            : "This goes to the CMU Cal team with your name. ")}
        <a href="/privacy" target="_blank" className={quietLink}>
          Privacy and your data
        </a>
      </p>
    </FormModal>
  );
}
