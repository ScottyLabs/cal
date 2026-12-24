import { useState, type FormEvent, type ReactNode } from "react";
import { Menu, MenuButton } from "@headlessui/react";
import { FiMoreHorizontal } from "react-icons/fi";
import Modal from "@components/Modal";
import Button, { buttonClass } from "@components/ui/Button";
import { MenuItems } from "@components/ui/Menu";
import { failure } from "./failure";

export const count = (n: number, noun: string, nouns = `${noun}s`) =>
  `${n} ${n === 1 ? noun : nouns}`;

/** "a, b and c" */
export const list = (items: string[]) => new Intl.ListFormat("en-GB").format(items);

type SectionProps = { title: string; hint?: string; action?: ReactNode; children: ReactNode };

export function Section({ title, hint, action, children }: SectionProps) {
  return (
    <section className="border-t border-line py-5">
      <div className="flex min-h-9 items-center justify-between gap-4">
        <h2 className="text-sm font-medium text-muted">{title}</h2>
        {action}
      </div>
      {hint && <p className="mt-1 text-[13px] text-muted">{hint}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}

export function Rows({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line">{children}</ul>;
}

/** `menu` holds the MenuItems of the row; `name` is what they act on. */
export function Row({
  name,
  menu,
  children,
}: {
  name: string;
  menu?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex min-h-11 items-center gap-2 py-2.5">
      <div className="min-w-0 flex-1 break-words text-sm">{children}</div>
      {menu && (
        <Menu>
          <MenuButton
            aria-label={`Options for ${name}`}
            className={`${buttonClass({ variant: "quiet", size: "icon" })} max-md:h-11 max-md:w-11`}
          >
            <FiMoreHorizontal size={16} />
          </MenuButton>
          <MenuItems>{menu}</MenuItems>
        </Menu>
      )}
    </li>
  );
}

type FormModalProps = {
  title: string;
  submit: string;
  danger?: boolean;
  disabled?: boolean;
  /** Said when it fails and trying again may help. */
  onFail: string;
  /** Closes the dialog when it returns. What it throws is shown in the dialog. */
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
};

/** A dialog that does one thing. It stays open with a sentence about what went wrong if that fails. */
export function FormModal({
  title,
  submit,
  danger = false,
  disabled = false,
  onFail,
  onSubmit,
  onClose,
  children,
}: FormModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSubmit();
      onClose();
    } catch (err) {
      setError(err instanceof Rejected ? err.message : failure(err, onFail));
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
          <Button onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            form="manager-form"
            variant={danger ? "danger" : "primary"}
            disabled={busy || disabled}
          >
            {submit}
          </Button>
        </>
      }
    >
      <form
        id="manager-form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-4 text-sm"
      >
        {children}
        {error && (
          <p role="alert" className="text-danger-text">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/** Thrown by an `onSubmit` with the sentence to show. */
export class Rejected extends Error {}
