"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useToast } from "~/context/ToastContext";
import { apiPost } from "../utils/api/api";
import FormModal from "./FormModal";
import Field, { inputClass } from "./ui/Field";
import Choices from "./ui/Choices";
import { quietLink } from "./ui/links";

const MAX_LENGTH = 2000;

/** Whether only the team hears of it, because it can be about the hosts. */
const KINDS = [
  { value: false, title: "Wrong details", line: "Such as the time or place" },
  { value: true, title: "Inappropriate or unsafe", line: "Such as harassment or a scam" },
];

type Props = {
  title?: string;
  /** The event it is about, in place of the page, and who holds it if they hear of it. */
  about?: { event_id: number; day: string; key?: string | null; title: string; hosts?: string };
  onClose: () => void;
};

/** Who gets a report. `hosts`: if they hear of it. */
function goesTo(hosts?: string, isUnsafe?: boolean) {
  if (isUnsafe) return "This goes only to the CMU Cal team, with your name.";
  return hosts
    ? `This goes to ${hosts} without your name, and to the CMU Cal team with your name.`
    : "This goes to the CMU Cal team with your name.";
}

export default function FeedbackModal({ title = "Send feedback", about, onClose }: Props) {
  const page = usePathname();
  const toast = useToast();
  const [message, setMessage] = useState("");
  const [isUnsafe, setIsUnsafe] = useState<boolean>();
  const isAsked = !!about && isUnsafe === undefined;
  const tooLong = message.length > MAX_LENGTH;

  return (
    <FormModal
      title={title}
      submit="Send"
      disabled={!message.trim() || tooLong || isAsked}
      onFail={() => `Couldn't send your ${about ? "report" : "feedback"}. Try again.`}
      onClose={onClose}
      onSubmit={async () => {
        const event = about && {
          event_id: about.event_id,
          day: about.day,
          key: about.key,
          is_unsafe: isUnsafe,
        };
        const name = about && `event ${about.event_id}, ${about.title}, ${about.day}`;
        await apiPost("/feedback", { message, page: name ?? page, ...event });
        toast({ message: about ? "Report sent" : "Feedback sent" });
      }}
    >
      {about && (
        <Choices label="Kind of problem" choices={KINDS} value={isUnsafe} onChange={setIsUnsafe} />
      )}
      <Field
        label={about ? "What's wrong with this event?" : "What can we improve?"}
        error={tooLong ? `${message.length} / ${MAX_LENGTH} characters` : null}
      >
        {(control) => (
          <textarea
            {...control}
            // Of a report the first thing is what kind it is.
            autoFocus={!about}
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <p className="mt-3 text-muted">
        {about && !isAsked && goesTo(about.hosts, isUnsafe)}{" "}
        <a href="/privacy" target="_blank" className={quietLink}>
          Privacy and your data
        </a>
      </p>
    </FormModal>
  );
}
