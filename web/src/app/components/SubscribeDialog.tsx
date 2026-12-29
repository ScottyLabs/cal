import { useState } from "react";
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
  /** There is a link already. */
  isShared: boolean;
  /** There is one now, or not any more. */
  onChange: () => void;
  /** There is a better way for that one, which is not a day behind. */
  onConnectGoogle: () => void;
  onClose: () => void;
};

/** Puts the schedule in another calendar app, which then keeps up with it by itself. */
export default function SubscribeDialog(props: Props) {
  const { scheduleId: id, isShared, onChange, onConnectGoogle, onClose } = props;
  const toast = useToast();
  // Whoever has the link can see the schedule, so looking at this does not make one.
  const [isWanted, setIsWanted] = useState(isShared);
  const load = async () => {
    const link = await shareFeed(id);
    if (!isShared) onChange();
    return link;
  };
  const { data: feed, error, retry } = useData(isWanted ? `me/feed/${id}` : "", load, BRIEF);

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
      onChange();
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
        !isWanted ? (
          <Button variant="primary" onClick={() => setIsWanted(true)}>
            Create link
          </Button>
        ) : (
          feed && (
            <>
              <Button onClick={() => void turnOff()}>Turn off link</Button>
              <Button variant="primary" onClick={() => void copy(feed)}>
                Copy link
              </Button>
            </>
          )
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
              : isWanted &&
                [1, 2].map((n) => (
                  <li key={n}>
                    <Skeleton className="h-11" />
                  </li>
                ))}
          </ul>
          {isWanted && (
            <p className="mb-2 text-muted">
              For a personal Gmail, copy the link. Then open Google Calendar on a computer, and
              choose "From URL" next to "Other calendars".
            </p>
          )}
          <p className="text-muted">
            {isWanted
              ? "Anyone with this link can see your schedule."
              : "Apple Calendar, Outlook and a personal Gmail need a link. Anyone who has it can see your schedule, and you can turn it off."}
          </p>
        </>
      )}
    </Modal>
  );
}
