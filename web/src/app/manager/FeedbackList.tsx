import { useState } from "react";
import Button from "@components/ui/Button";
import { useRecountRequests } from "@components/frame/Account";
import { LoadError } from "@components/ui/States";
import { useToast } from "~/context/ToastContext";
import { useResource } from "../hooks/useResource";
import { finishFeedback, getFeedback } from "../utils/api/feedback";
import { formatDay } from "../utils/calendarUtils";
import { Rows } from "./parts";

/** "event 5, Game night, 2027-01-12" as the report of a problem names it. */
const EVENT = /^event (\d+), (.+), (\d{4}-\d\d-\d\d)$/;

function About({ page }: { page: string }) {
  const [, id, title, day] = EVENT.exec(page) ?? [];
  const href = id ? `/events/${id}?day=${day}` : page;
  return (
    <a href={href} className="underline decoration-line-strong underline-offset-2">
      {title ?? page}
    </a>
  );
}

/** What people sent, for site admins. Takes no space when there is nothing. */
export default function FeedbackList() {
  const { data, error, retry } = useResource(getFeedback, "");
  const [done, setDone] = useState<number[]>([]);
  const toast = useToast();
  const recount = useRecountRequests();
  const shown = data?.filter(({ id }) => !done.includes(id)) ?? [];

  const finish = async (id: number) => {
    setDone((prev) => [...prev, id]);
    try {
      await finishFeedback(id);
      recount();
    } catch (err) {
      console.error("Failed to finish the feedback:", err);
      setDone((prev) => prev.filter((other) => other !== id));
      toast({ message: "Couldn't save. Try again." });
    }
  };

  if (shown.length === 0 && !error) return null;
  return (
    <section className="mb-10 max-w-3xl">
      <h2 className="heading mb-2.5">Feedback</h2>
      {error && <LoadError onRetry={retry}>Couldn't load feedback.</LoadError>}
      <Rows>
        {shown.map(({ id, message, page, sent, name, email }) => (
          <li key={id} className="flex items-start gap-4 py-3">
            <div className="min-w-0 flex-1 break-words">
              <p className="whitespace-pre-line">{message}</p>
              <p className="text-muted">
                {name}, <a href={`mailto:${email}`}>{email}</a>
              </p>
              <p className="text-faint">
                {formatDay(new Date(sent))}, <About page={page} />
              </p>
            </div>
            <Button
              size="sm"
              aria-label={`Mark feedback from ${name} as done`}
              onClick={() => void finish(id)}
            >
              Done
            </Button>
          </li>
        ))}
      </Rows>
    </section>
  );
}
