import Button from "@components/ui/Button";
import Part from "@components/ui/Part";
import { Rows } from "@components/ui/Row";
import { LoadError } from "@components/ui/States";
import { useToast } from "~/context/ToastContext";
import { propose } from "../data/store";
import { useData } from "../data/useData";
import { finishFeedback, getFeedback } from "../utils/api/feedback";
import { formatDay } from "../utils/calendarUtils";
import { textLink } from "@components/ui/links";

/** "event 5, Game night, 2027-01-12" as the report of a problem names it. */
const EVENT = /^event (\d+), (.+), (\d{4}-\d\d-\d\d)$/;

function About({ page }: { page: string }) {
  const [, id, title, day] = EVENT.exec(page) ?? [];
  const href = id ? `/events/${id}?day=${day}` : page;
  return (
    <a href={href} className={textLink}>
      {title ?? page}
    </a>
  );
}

const FEEDBACK = "feedback";

/** What people sent, for site admins. Takes no space when there is nothing. */
export default function FeedbackList() {
  const { data = [], error, retry } = useData(FEEDBACK, getFeedback);
  const toast = useToast();

  const finish = async (id: number) => {
    try {
      await propose<typeof data>(
        FEEDBACK,
        (list) => list.filter((one) => one.id !== id),
        () => finishFeedback(id),
        ["requests/", "updates"],
      );
    } catch (err) {
      console.error("Failed to finish the feedback:", err);
      toast({ message: "Couldn't save your change. Try again." });
    }
  };

  if (data.length === 0 && !error) return null;
  return (
    <Part title="Feedback">
      {error && <LoadError onRetry={retry}>Couldn't load feedback.</LoadError>}
      <Rows>
        {data.map(({ id, message, page, is_unsafe: isUnsafe, sent, name, email }) => (
          <li key={id} className="flex items-start gap-4 py-3">
            <div className="min-w-0 flex-1 break-words">
              {isUnsafe && (
                <p>
                  <b className="font-semibold">Inappropriate or unsafe.</b> The hosts weren't told.
                </p>
              )}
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
    </Part>
  );
}
