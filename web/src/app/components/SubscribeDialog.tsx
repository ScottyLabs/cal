import { useToast } from "~/context/ToastContext";
import { BRIEF, useData } from "../data/useData";
import { shareFeed, stopFeed } from "../utils/api/schedules";
import Modal from "./Modal";
import Button, { buttonClass } from "./ui/Button";
import { LoadError, Skeleton } from "./ui/States";

/** Where each app takes the address of a calendar. */
const apps = (feed: string) => {
  const webcal = feed.replace(/^https?:/, "webcal:");
  const outlook = new URLSearchParams({ url: feed, name: "CMU Cal" });
  return {
    "Apple Calendar": webcal,
    Outlook: `https://outlook.office.com/calendar/0/addfromweb?${outlook.toString()}`,
  };
};

type Props = {
  scheduleId: number;
  /** There is a better way for that one, which is not a day behind. */
  onConnectGoogle: () => void;
  onClose: () => void;
};

/** Puts the schedule in another calendar app, which then keeps up with it by itself. */
export default function SubscribeDialog({ scheduleId: id, onConnectGoogle, onClose }: Props) {
  const toast = useToast();
  const { data: feed, error, retry } = useData(`me/feed/${id}`, () => shareFeed(id), BRIEF);

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast({ message: "Link copied" });
    } catch (err) {
      console.error("Failed to copy the calendar link:", err);
      toast({ message: "Couldn't copy the link. Try again." });
    }
  };

  const turnOff = async () => {
    try {
      await stopFeed(id);
      toast({ message: "Calendar link turned off" });
      onClose();
    } catch (err) {
      console.error("Failed to turn off the calendar link:", err);
      toast({ message: "Couldn't turn off the link. Try again." });
    }
  };

  return (
    <Modal
      show
      onClose={onClose}
      title="Add to another calendar"
      footer={
        feed && (
          <>
            <Button onClick={() => void turnOff()}>Turn off link</Button>
            <Button variant="primary" onClick={() => void copy(feed)}>
              Copy link
            </Button>
          </>
        )
      }
    >
      {error ? (
        <LoadError onRetry={retry}>Couldn't create a calendar link.</LoadError>
      ) : (
        <>
          <p>Shows the classes and events you're going to, and updates automatically.</p>
          <ul className="my-4 flex flex-col gap-2">
            <li>
              <Button
                variant="outline"
                size="lg"
                className="w-full"
                onClick={() => {
                  onClose();
                  onConnectGoogle();
                }}
              >
                Google Calendar (Andrew account)
              </Button>
            </li>
            {feed
              ? Object.entries(apps(feed)).map(([app, href]) => (
                  <li key={app}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${buttonClass({ variant: "outline", size: "lg" })} w-full`}
                    >
                      {app}
                    </a>
                  </li>
                ))
              : [1, 2].map((n) => (
                  <li key={n}>
                    <Skeleton className="h-11" />
                  </li>
                ))}
          </ul>
          <p className="mb-2 text-muted">
            For a personal Gmail, copy the link. Then open Google Calendar on a computer, and choose
            "From URL" next to "Other calendars".
          </p>
          <p className="text-muted">Anyone with this link can see your schedule.</p>
        </>
      )}
    </Modal>
  );
}
