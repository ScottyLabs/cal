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
  /** In the row of actions of what it is about, where it is the main one. */
  isMain?: boolean;
};

/** The answer to a request. The buttons leave with it. */
export default function YesOrNo({ yes, about, onAnswer, isMain = false }: Props) {
  const { refresh } = useCalendar();
  const toast = useToast();
  const [isBusy, setIsBusy] = useState(false);

  const answer = async (isYes: boolean) => {
    if (isBusy) return;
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
    <div className={isMain ? "contents" : "flex gap-1.5"}>
      <Button
        size={isMain ? "lg" : "sm"}
        variant={isMain ? "primary" : "outline"}
        className={isMain ? "flex-1" : ""}
        aria-label={`${yes} ${about}`}
        aria-disabled={isBusy}
        onClick={() => void answer(true)}
      >
        {yes}
      </Button>
      <Button
        size={isMain ? "lg" : "sm"}
        variant={isMain ? "neutral" : "quiet"}
        aria-label={`Decline ${about}`}
        aria-disabled={isBusy}
        onClick={() => void answer(false)}
      >
        Decline
      </Button>
    </div>
  );
}
