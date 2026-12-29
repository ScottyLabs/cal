import { useState } from "react";
import { useRouter } from "next/navigation";
import { useCalendar } from "~/context/CalendarContext";
import { useToast } from "~/context/ToastContext";
import { useOpen } from "../../hooks/useOpen";
import { BRIEF, useData } from "../../data/useData";
import type { EventType } from "../../types/EventType";
import { tooOften } from "../../utils/api/api";
import { deleteEvent, fetchEvent } from "../../utils/api/events";
import { people } from "../../utils/dates";
import type { Session } from "../../utils/session";
import FormModal from "../FormModal";
import Modal from "../Modal";
import { LoadError, Skeleton } from "../ui/States";
import HostMessage from "./HostMessage";
import WhichDates from "./WhichDates";
import { isOver, startOf } from "../../utils/session";

type Props = {
  session: Session;
  size: "panel" | "page";
  onClose: () => void;
};

/** Takes the event down, or some of its dates. When people go to it that is canceling, and they hear of it. */
export default function CancelEvent({ session, size, onClose }: Props) {
  const { event_id: id, day } = session;
  // How many would hear of it is not on its page.
  const { data, error, retry } = useData(`ask/${id}/${day}`, () => fetchEvent(id, day), BRIEF);
  if (data) {
    return (
      <Ask
        event={{ ...data, day: data.recurrence_rule ? day : undefined }}
        shown={startOf(session)}
        isOver={isOver(session)}
        size={size}
        onClose={onClose}
      />
    );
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

type AskProps = Omit<Props, "session"> & {
  /** With the `day` when it repeats. */
  event: EventType;
  /** When the one is that the person looks at. */
  shown: Date;
  isOver: boolean;
};

function Ask({ event, shown, isOver, size, onClose }: AskProps) {
  const { title, day, guest_list: hasList, tells = { date: 0, later: 0 } } = event;
  const [only, setOnly] = useState(!!day);
  const [message, setMessage] = useState("");
  const { refresh, goTo } = useCalendar();
  const { close } = useOpen();
  const router = useRouter();
  const toast = useToast();
  const count = only ? tells.date : tells.later;
  // As in the menu, where one that repeats is canceled also when nobody goes.
  const isCanceling = count > 0 || (!!day && !isOver);
  const verb = isCanceling ? "Cancel" : "Delete";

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
        toast({ message: `${title} was ${isCanceling ? "canceled" : "deleted"}` });
        if (size === "panel") return close();
        // Beside the calendar it is there already.
        goTo(shown);
        router.replace("/");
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
        <p className="text-muted">
          {hasList && isOver && "The list of who came will be deleted too. "}This can't be undone.
        </p>
      )}
    </FormModal>
  );
}
