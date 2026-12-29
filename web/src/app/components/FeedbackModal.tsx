"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useToast } from "~/context/ToastContext";
import { useOpen } from "../hooks/useOpen";
import { apiPost } from "../utils/api/api";
import { toParam } from "../utils/open";
import { type Session, titleOf } from "../utils/session";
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

type Reported = {
  /** "event", "class" or "club" */
  what: string;
  /** Where the team finds it. */
  page: string;
  /** Of an event, and who holds it if they hear of it. Of anything else only the team does. */
  event?: { event_id: number; day: string; key?: string | null; hosts?: string };
};
type Props = {
  /** What a report is about. Without it, this is about the app. */
  about?: Reported;
  onClose: () => void;
};

/** How the page of a report names a class or an event, which the list of the team reads. */
export const pageOfDate = (session: Session) =>
  `event ${session.event_id}, ${titleOf(session)}, ${session.day}`;

/** Who gets a report. `hosts`: if they hear of it. */
function goesTo(hosts?: string, isUnsafe?: boolean) {
  if (isUnsafe) return "This goes only to the CMU Cal team, with your name.";
  return hosts
    ? `This goes to ${hosts} without your name, and to the CMU Cal team with your name.`
    : "This goes to the CMU Cal team with your name.";
}

export default function FeedbackModal({ about, onClose }: Props) {
  const path = usePathname();
  const { open } = useOpen();
  const event = about?.event;
  const toast = useToast();
  const [message, setMessage] = useState("");
  const [isUnsafe, setIsUnsafe] = useState<boolean>();
  const isAsked = !!event && isUnsafe === undefined;
  const tooLong = message.length > MAX_LENGTH;

  return (
    <FormModal
      title={about ? "Report a problem" : "Send feedback"}
      submit="Send"
      disabled={!message.trim() || tooLong || isAsked}
      onFail={() => `Couldn't send your ${about ? "report" : "feedback"}. Try again.`}
      onClose={onClose}
      onSubmit={async () => {
        const page = about?.page ?? (open ? `${path}?open=${toParam(open)}` : path);
        const { event_id, day, key } = event ?? {};
        await apiPost("/feedback", {
          message,
          page,
          ...(event && { event_id, day, key, is_unsafe: isUnsafe }),
        });
        toast({ message: about ? "Report sent" : "Feedback sent" });
      }}
    >
      {event && (
        <Choices label="Kind of problem" choices={KINDS} value={isUnsafe} onChange={setIsUnsafe} />
      )}
      <Field
        label={about ? `What's wrong with this ${about.what}?` : "What can we improve?"}
        error={tooLong ? `${message.length} / ${MAX_LENGTH} characters` : null}
      >
        {(control) => (
          <textarea
            {...control}
            // Of a report the first thing is what kind it is.
            autoFocus={!event}
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
      <p className="mt-3 text-muted">
        {about && !isAsked && goesTo(event?.hosts, isUnsafe)}{" "}
        <a href="/privacy" target="_blank" className={quietLink}>
          Privacy and your data
        </a>
      </p>
    </FormModal>
  );
}
