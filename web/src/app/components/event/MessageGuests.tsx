import { useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useToast } from "~/context/ToastContext";
import { statusOf } from "../../utils/api/api";
import { messageGuests } from "../../utils/api/events";
import { people } from "../../utils/dates";
import type { Session } from "../../utils/session";
import type { GuestList } from "../../utils/types";
import FormModal from "../FormModal";
import Field, { inputClass } from "../ui/Field";
import { LINK } from "./Host";

// As in the API.
const LONGEST = 2000;

function Check({
  children,
  checked,
  onChange,
}: {
  children: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 max-md:min-h-11">
      <input
        type="checkbox"
        className="h-4 w-4 flex-shrink-0 accent-ink"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  );
}

/** One message to everyone who signed up for this date. */
export default function MessageGuests({
  session,
  guests,
  hasEmail,
}: {
  session: Session;
  guests: GuestList["guests"];
  /** Otherwise they only see it in the app, and cannot answer. */
  hasEmail: boolean;
}) {
  const { dbUser } = useAuth();
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [toWaitlist, setToWaitlist] = useState(false);
  const [canReply, setCanReply] = useState(false);
  const others = guests.filter(({ email }) => email !== dbUser?.email);
  const inLine = others.filter(({ waiting }) => waiting).length;
  const count = toWaitlist ? others.length : others.length - inLine;
  const tooLong = message.trim().length > LONGEST;
  if (others.length === inLine) return null;

  return (
    <>
      <button type="button" className={LINK} onClick={() => setIsOpen(true)}>
        Message guests
      </button>
      {isOpen && (
        <FormModal
          title="Message guests"
          submit="Send"
          disabled={!message.trim() || tooLong}
          onFail={(error) =>
            statusOf(error) === 429
              ? "You can message your guests 3 times a day. Try again tomorrow."
              : "Couldn't send your message. Try again."
          }
          onClose={() => setIsOpen(false)}
          onSubmit={async () => {
            const { sent } = await messageGuests(session.event_id, {
              day: session.day,
              message: message.trim(),
              waiting: toWaitlist,
              can_reply: canReply,
            });
            setMessage("");
            toast({ message: `Sent to ${people(sent)}` });
          }}
        >
          <p className="text-muted">
            Goes to {people(count)}, with your name. They'll see it in CMU Cal
            {hasEmail && " or get an email"}.
          </p>
          <Field
            label="Message"
            error={tooLong ? `Too long: ${message.trim().length} / ${LONGEST} characters` : null}
          >
            {(control) => (
              <textarea
                {...control}
                autoFocus
                rows={5}
                className={inputClass}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            )}
          </Field>
          <div>
            {inLine > 0 && (
              <Check checked={toWaitlist} onChange={setToWaitlist}>
                {`Also to ${people(inLine)} on the waitlist`}
              </Check>
            )}
            {hasEmail && (
              <Check checked={canReply} onChange={setCanReply}>
                Replies go to your email
              </Check>
            )}
          </div>
        </FormModal>
      )}
    </>
  );
}
