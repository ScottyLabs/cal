"use client";

import { DialogTitle } from "@headlessui/react";
import { usePathname } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";

import { apiPost } from "../utils/api/api";
import Modal from "./Modal";

const MAX_LENGTH = 2000;

export default function FeedbackModal({ onClose }: { onClose: () => void }) {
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
      await apiPost("/users/feedback", { message, page });
      setStatus("sent");
    } catch (err) {
      console.error("Failed to send feedback:", err);
      setStatus("failed");
    }
  };

  return (
    <Modal show onClose={onClose}>
      <DialogTitle className="mb-3 text-lg text-gray-900 dark:text-gray-100">
        Send feedback
      </DialogTitle>
      {status === "sent" ? (
        <p role="status" className="text-sm text-gray-500 dark:text-gray-400">
          Thanks
        </p>
      ) : (
        <form onSubmit={(e) => void send(e)}>
          <textarea
            autoFocus
            aria-label="Feedback"
            placeholder="What is broken or missing?"
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded-lg border border-gray-300 bg-white p-3 text-base text-gray-900 md:text-sm dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100"
          />
          {(tooLong || status === "failed") && (
            <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">
              {tooLong
                ? `${message.length} of ${MAX_LENGTH} characters`
                : "Could not send. Try again."}
            </p>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-gray-100 px-4 py-2 text-sm text-gray-900 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-100 dark:hover:bg-gray-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!message.trim() || tooLong || status === "sending"}
              className="rounded-lg bg-blue-500 px-4 py-2 text-sm text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
