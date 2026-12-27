import { useState } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { useToast } from "~/context/ToastContext";
import { refusal } from "../utils/api/claims";
import Button from "./ui/Button";

type Props = {
  yes: "Accept" | "Approve";
  /** What it is about, for screen readers. */
  about: string;
  onAnswer: (isYes: boolean) => Promise<unknown>;
};

/** The answer to a request. The buttons leave with it. */
export default function YesOrNo({ yes, about, onAnswer }: Props) {
  const { refresh } = useCalendar();
  const toast = useToast();
  const [isBusy, setIsBusy] = useState(false);

  const answer = async (isYes: boolean) => {
    setIsBusy(true);
    try {
      await onAnswer(isYes);
    } catch (error) {
      console.error("Failed to answer a request", error);
      toast({ message: refusal(error, "Couldn't save your response. Try again.").error });
      setIsBusy(false);
    }
    refresh();
  };
  return (
    <div className="flex gap-1.5">
      <Button
        size="sm"
        variant="outline"
        aria-label={`${yes} ${about}`}
        disabled={isBusy}
        onClick={() => void answer(true)}
      >
        {yes}
      </Button>
      <Button
        size="sm"
        variant="quiet"
        aria-label={`Decline ${about}`}
        disabled={isBusy}
        onClick={() => void answer(false)}
      >
        Decline
      </Button>
    </div>
  );
}
