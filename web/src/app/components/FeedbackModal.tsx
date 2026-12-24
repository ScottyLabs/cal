"use client";

import { usePathname } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

import { apiPost } from "../utils/api/api";
import Modal from "./Modal";
import Button from "./ui/Button";
import Field, { inputClass } from "./ui/Field";

const MAX_LENGTH = 2000;

type Props = {
  title?: string;
  /** What it is about, in place of the page. */
  about?: string;
  onClose: () => void;
};

export default function FeedbackModal({ title = "Send feedback", about, onClose }: Props) {
  const page = usePathname();
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"editing" | "sending" | "sent" | "failed">("editing");
  const tooLong = message.length > MAX_LENGTH;

  useEffect(() => {
    if (status !== "sent") return;
    const timer = setTimeout(onClose, 1500);
    return () => clearTimeout(timer);
  }, [status, onClose]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    setStatus("sending");
    try {
      await apiPost("/users/feedback", { message, page: about ?? page });
      setStatus("sent");
    } catch (err) {
      console.error("Failed to send feedback:", err);
      setStatus("failed");
    }
  };

  if (status === "sent") {
    return (
      <Modal show onClose={onClose} title={title}>
        <p role="status" className="text-sm text-muted">
          Thanks
        </p>
      </Modal>
    );
  }

  let error = null;
  if (tooLong) error = `${message.length} of ${MAX_LENGTH} characters`;
  else if (status === "failed") error = "Could not send. Try again.";

  return (
    <Modal
      show
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            form="feedback"
            variant="primary"
            disabled={!message.trim() || tooLong || status === "sending"}
          >
            Send
          </Button>
        </>
      }
    >
      <form id="feedback" onSubmit={(e) => void send(e)}>
        <Field label="What is broken or missing?" error={error}>
          {(control) => (
            <textarea
              {...control}
              autoFocus
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={inputClass}
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}
