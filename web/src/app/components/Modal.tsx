import type { ReactNode } from "react";
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from "@headlessui/react";
import Button from "./ui/Button";
import Icon from "./ui/Icon";

type ModalProps = {
  show: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  /** Stays at the bottom while the content scrolls. */
  footer?: ReactNode;
};

/** A dialog in the middle of the screen, or a sheet from the bottom on phones. */
export default function Modal({ show, onClose, title, children, footer }: ModalProps) {
  return (
    <Dialog open={show} onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-[rgb(10_10_14/0.28)]" />
      <div className="fixed inset-0 flex items-end justify-center md:items-center md:p-4">
        <DialogPanel className="relative flex max-h-[92dvh] w-full flex-col rounded-t-[10px] bg-surface pb-[env(safe-area-inset-bottom)] text-ink shadow-float md:max-w-[440px] md:rounded-[10px]">
          <DialogTitle className="title flex-shrink-0 break-words px-5 pb-1 pr-14 pt-[17px]">
            {title}
          </DialogTitle>
          <Button
            variant="faint"
            size="icon"
            aria-label="Close"
            className="absolute right-3 top-3.5 max-md:right-2 max-md:top-2.5"
            onClick={onClose}
          >
            <Icon name="close" />
          </Button>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2.5">{children}</div>
          {footer && (
            <div className="flex flex-shrink-0 justify-end gap-2 px-5 pb-5 pt-1">{footer}</div>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
}
