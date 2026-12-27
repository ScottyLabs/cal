import { acceptHosting, removeHost } from "../../utils/api/events";
import type { EventPage } from "../../utils/types";
import YesOrNo from "../YesOrNo";

type Props = { page: EventPage & { asked: NonNullable<EventPage["asked"]> } };

/** Another host was asked to hold it too. Its people answer here. */
export default function HostRequest({ page: { id, title, host, asked } }: Props) {
  if (!asked.can_answer) {
    return <p className="mt-4 text-muted">Waiting for {asked.name} to accept</p>;
  }
  return (
    <section aria-label="Co-host invite" className="mt-4 border-y border-line py-3">
      <p className="mb-2">
        <b className="font-semibold">{host.name}</b> invited{" "}
        {asked.kind === "person" ? "you" : asked.name} to co-host this event.
      </p>
      <YesOrNo
        yes="Accept"
        about={`co-hosting ${title}`}
        onAnswer={(isYes) => (isYes ? acceptHosting : removeHost)(id)}
      />
    </section>
  );
}
