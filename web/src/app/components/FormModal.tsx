"use client";

import { type FormEvent, type ReactNode, useId, useState } from "react";
import Modal from "./Modal";
import Button from "./ui/Button";

type Props = {
  title: string;
  submit: string;
  /** What closes it, where "Cancel" could mean something else. */
  dismiss?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Closes the dialog when it returns. */
  onSubmit: () => Promise<void>;
  /** What to say about what `onSubmit` threw. */
  onFail: (error: unknown) => ReactNode;
  onClose: () => void;
  children: ReactNode;
};

/** A dialog that does one thing. It stays open with a sentence about what went wrong if that fails. */
export default function FormModal({
  title,
  submit,
  dismiss = "Cancel",
  danger = false,
  disabled = false,
  onSubmit,
  onFail,
  onClose,
  children,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ReactNode>(null);
  const id = useId();

  const send = async (event: FormEvent) => {
    event.preventDefault();
    // React passes it on to a form that this dialog was opened from, which would save too.
    event.stopPropagation();
    setBusy(true);
    setProblem(null);
    try {
      await onSubmit();
      onClose();
    } catch (error) {
      console.error("Failed:", title, error);
      setProblem(onFail(error));
      setBusy(false);
    }
  };

  return (
    <Modal
      show
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>{dismiss}</Button>
          <Button
            type="submit"
            form={id}
            variant={danger ? "danger" : "primary"}
            disabled={busy || disabled}
          >
            {submit}
          </Button>
        </>
      }
    >
      <form id={id} noValidate onSubmit={(event) => void send(event)} className="space-y-4">
        {children}
        {problem && (
          <p role="alert" className="text-now">
            {problem}
          </p>
        )}
      </form>
    </Modal>
  );
}
