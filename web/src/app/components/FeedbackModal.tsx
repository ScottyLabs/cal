"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useToast } from "~/context/ToastContext";
import { apiPost } from "../utils/api/api";
import FormModal from "./FormModal";
import Field, { inputClass } from "./ui/Field";
import { textLink } from "./ui/links";

const MAX_LENGTH = 2000;

type Props = {
  title?: string;
  /** The event it is about, in place of the page. */
  about?: string;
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
        await apiPost("/feedback", { message, page: about ?? page });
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
        <a href="/privacy" target="_blank" className={textLink}>
          Privacy and your data
        </a>
      </p>
    </FormModal>
  );
}
