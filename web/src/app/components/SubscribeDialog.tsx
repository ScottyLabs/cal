import { useToast } from "~/context/ToastContext";
import { useResource } from "../hooks/useResource";
import { shareFeed, stopFeed } from "../utils/api/schedules";
import Modal from "./Modal";
import Button, { buttonClass } from "./ui/Button";
import { LoadError, Skeleton } from "./ui/States";

/** Where each app takes the address of a calendar. */
const apps = (feed: string, name: string) => {
  const webcal = feed.replace(/^https?:/, "webcal:");
  const outlook = new URLSearchParams({ url: feed, name: `CMU Cal, ${name}` });
  return {
    "Google Calendar": `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`,
    "Apple Calendar": webcal,
    Outlook: `https://outlook.office.com/calendar/0/addfromweb?${outlook.toString()}`,
  };
};

const loadFeed = (id: string) => shareFeed(Number(id));

type Props = { schedule: { id: number; name: string }; onClose: () => void };

/** Puts a schedule in another calendar app, which then keeps up with it by itself. */
export default function SubscribeDialog({ schedule: { id, name }, onClose }: Props) {
  const toast = useToast();
  const { data: feed, error, retry } = useResource(loadFeed, String(id));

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
      title="Add to your calendar"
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
          <p>
            {name} stays up to date in your calendar app. Google can take up to a day to show
            changes.
          </p>
          <ul className="my-4 flex flex-col gap-2">
            {feed
              ? Object.entries(apps(feed, name)).map(([app, href]) => (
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
              : [1, 2, 3].map((n) => (
                  <li key={n}>
                    <Skeleton className="h-11" />
                  </li>
                ))}
          </ul>
          <p className="text-muted">Anyone with this link can see your schedule.</p>
        </>
      )}
    </Modal>
  );
}
