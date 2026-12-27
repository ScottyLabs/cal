import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCalendar } from "~/context/CalendarContext";
import { useToast } from "~/context/ToastContext";
import { useOpen } from "../../hooks/useOpen";
import { useResource } from "../../hooks/useResource";
import type { EventType } from "../../types/EventType";
import { tooOften } from "../../utils/api/api";
import { deleteEvent, fetchEvent } from "../../utils/api/events";
import { people } from "../../utils/dates";
import { sourceOf } from "../../utils/event";
import type { Session } from "../../utils/session";
import FormModal from "../FormModal";
import Modal from "../Modal";
import { LoadError, Skeleton } from "../ui/States";
import HostMessage from "./HostMessage";
import WhichDates from "./WhichDates";

type Props = {
  session: Session;
  size: "panel" | "page";
  onClose: () => void;
};

const load = (key: string) => {
  const [id, day] = key.split("/");
  return fetchEvent(Number(id), day);
};

/** Takes the event down, or some of its dates. When people go to it that is canceling, and they hear of it. */
export default function CancelEvent({ session, size, onClose }: Props) {
  // How many would hear of it is not on its page.
  const { data, error, retry } = useResource(load, `${session.event_id}/${session.day}`);
  if (data) {
    const day = data.recurrence_rule ? session.day : undefined;
    return <Ask event={{ ...data, day }} size={size} onClose={onClose} />;
  }
  return (
    <Modal show title={session.title} onClose={onClose}>
      {error ? (
        <LoadError onRetry={retry}>Couldn't load this event.</LoadError>
      ) : (
        <Skeleton className="h-16" />
      )}
    </Modal>
  );
}

function Ask({ event, size, onClose }: { event: EventType } & Omit<Props, "session">) {
  const { title, day, tells = { date: 0, later: 0 } } = event;
  const [only, setOnly] = useState(!!day);
  const [message, setMessage] = useState("");
  const { refresh } = useCalendar();
  const { close } = useOpen();
  const router = useRouter();
  const toast = useToast();
  const count = only ? tells.date : tells.later;
  const verb = count > 0 ? "Cancel" : "Delete";
  const source = sourceOf(event);

  return (
    <FormModal
      title={`${verb} ${title}?`}
      submit={`${verb} event`}
      dismiss="Keep event"
      danger
      onFail={(error) => tooOften(error) ?? `Couldn't ${verb.toLowerCase()} the event. Try again.`}
      onClose={onClose}
      onSubmit={async () => {
        await deleteEvent(event.id, {
          ...(day && { dates: { from: day, only } }),
          ...(count > 0 && message.trim() && { message: message.trim() }),
        });
        refresh();
        toast({ message: `${title} was ${count > 0 ? "canceled" : "deleted"}` });
        if (size === "page") router.replace("/");
        else close();
      }}
    >
      {day && <WhichDates day={day} only={only} onChange={setOnly} />}
      {count > 0 ? (
        <>
          <p className="text-muted">
            {`${people(count)} will be notified and see it as canceled on their calendar.`}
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
  );
}
