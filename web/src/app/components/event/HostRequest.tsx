import { useState } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useToast } from "~/context/ToastContext";
import { acceptHosting, removeHost } from "../../utils/api/events";
import type { EventPage } from "../../utils/types";
import { useAccountReload } from "../frame/Account";
import Button from "../ui/Button";

type Props = { page: EventPage & { asked: NonNullable<EventPage["asked"]> } };

/** Another host was asked to hold it too. Its people answer here. */
export default function HostRequest({ page: { id, host, asked } }: Props) {
  const { refresh } = useCalendar();
  const reloadAccount = useAccountReload();
  const toast = useToast();
  const [isBusy, setIsBusy] = useState(false);
  if (!asked.can_answer) {
    return <p className="mt-4 text-muted">Waiting for {asked.name} to accept</p>;
  }

  const answer = async (send: (eventId: number) => Promise<unknown>) => {
    setIsBusy(true);
    try {
      await send(id);
      refresh();
      reloadAccount();
    } catch (error) {
      console.error("Failed to answer who hosts", id, error);
      toast({ message: "Couldn't save your answer. Try again." });
    }
    setIsBusy(false);
  };
  return (
    <section aria-label="Request to host" className="mt-4 border-y border-line py-3">
      <p>
        <b className="font-semibold">{host.name}</b> asked{" "}
        {asked.kind === "person" ? "you" : asked.name} to host this event with them.
      </p>
      <div className="mt-2.5 flex gap-2 max-md:[&>*]:flex-1">
        <Button
          size="sm"
          variant="primary"
          disabled={isBusy}
          onClick={() => void answer(acceptHosting)}
        >
          Accept
        </Button>
        <Button size="sm" disabled={isBusy} onClick={() => void answer(removeHost)}>
          Decline
        </Button>
      </div>
    </section>
  );
}
