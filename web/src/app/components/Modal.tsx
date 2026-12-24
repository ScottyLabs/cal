import { ReactNode } from "react";
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from "@headlessui/react";
import { FiX } from "react-icons/fi";

type ModalProps = {
  show: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  /** Stays at the bottom while the content scrolls. */
  footer?: ReactNode;
};

/** A dialog in the middle of the screen, or a sheet from the bottom on phones. */
export default function Modal({ show, onClose, title, children, footer }: ModalProps) {
  return (
    <Dialog open={show} onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-black/30 dark:bg-black/60" />
      <div className="fixed inset-0 flex items-end justify-center md:items-center md:p-4">
        <DialogPanel className="relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-raised text-ink shadow-float md:max-w-lg md:rounded-2xl md:border md:border-line">
          {title && (
            <DialogTitle className="flex-shrink-0 px-6 pb-1 pr-14 pt-5 text-lg font-medium">
              {title}
            </DialogTitle>
          )}
          <button
            type="button"
            aria-label="Close"
            className="absolute right-3 top-4 z-10 rounded-lg p-2 text-muted hover:bg-fill hover:text-ink"
            onClick={onClose}
          >
            <FiX size={18} />
          </button>
          <div className={`min-h-0 flex-1 overflow-y-auto px-6 ${title ? "pt-3" : "pt-6"} pb-6`}>
            {children}
          </div>
          {footer && (
            <div className="flex flex-shrink-0 justify-end gap-2 border-t border-line px-6 py-4">
              {footer}
            </div>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
}
