import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useCalendar } from "~/context/CalendarContext";
import { useDraft } from "~/context/DraftContext";
import type { EventType } from "../../types/EventType";
import { tooOften } from "../../utils/api/api";
import { deleteEvent } from "../../utils/api/events";
import { onlyOn, people } from "../../utils/dates";
import { sourceOf } from "../../utils/event";
import FormModal from "../FormModal";
import { LINK } from "./Host";
import HostMessage from "./HostMessage";

/** Takes the event down, or some of its dates. When people go to it that is canceling, and they hear of it. */
export default function CancelEvent({ event }: { event: EventType }) {
  const { title, day, guest_list: isSignUp, tells = { date: 0, later: 0 } } = event;
  const [isAsking, setIsAsking] = useState(false);
  const [only, setOnly] = useState(!!day);
  const [message, setMessage] = useState("");
  const { done } = useDraft();
  const { refresh } = useCalendar();
  const router = useRouter();
  const name = useId();
  const count = only ? tells.date : tells.later;
  const verb = count > 0 ? "Cancel" : "Delete";
  const source = sourceOf(event);

  return (
    <p className="mt-4">
      <button type="button" className={`${LINK} max-md:h-9`} onClick={() => setIsAsking(true)}>
        {tells.later > 0 ? "Cancel event" : "Delete event"}
      </button>
      {isAsking && (
        <FormModal
          title={`${verb} ${title}?`}
          submit={`${verb} event`}
          dismiss="Keep event"
          danger
          onFail={(error) =>
            tooOften(error) ?? `Couldn't ${verb.toLowerCase()} the event. Try again.`
          }
          onClose={() => setIsAsking(false)}
          onSubmit={async () => {
            await deleteEvent(event.id, {
              ...(day && { dates: { from: day, only } }),
              ...(count > 0 && message.trim() && { message: message.trim() }),
            });
            done();
            refresh();
            router.replace("/");
          }}
        >
          {day && (
            <div role="radiogroup" aria-label="Which dates" className="grid gap-2">
              {[true, false].map((one) => (
                <label
                  key={String(one)}
                  className="flex cursor-pointer items-center gap-2.5 rounded-control px-4 py-3 font-semibold shadow-outline has-[:checked]:shadow-[inset_0_0_0_1.5px_rgb(var(--ink))]"
                >
                  <input
                    type="radio"
                    name={name}
                    className="h-4 w-4 flex-shrink-0 accent-ink"
                    checked={only === one}
                    onChange={() => setOnly(one)}
                  />
                  {one ? onlyOn(day) : "This and all later dates"}
                </label>
              ))}
            </div>
          )}
          {count > 0 ? (
            <>
              <p className="text-muted">
                {`${people(count)} ${count === 1 ? "is" : "are"} ${isSignUp ? "signed up" : "going"}. They'll be notified and see it as canceled on their calendar.`}
              </p>
              <HostMessage value={message} onChange={setMessage} />
            </>
          ) : (
            <p className="text-muted">This can't be undone.</p>
          )}
          {source && !day && (
            <p>{`This event comes from ${source}. Delete it there too, or it will come back.`}</p>
          )}
        </FormModal>
      )}
    </p>
  );
}
