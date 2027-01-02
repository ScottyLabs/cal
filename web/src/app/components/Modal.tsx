import { type ReactNode, useEffect, useRef } from "react";
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from "@headlessui/react";
import { useBackCloses } from "../hooks/useBackCloses";
import { useSecondTap } from "../hooks/useSecondTap";
import Button from "./ui/Button";
import Icon from "./ui/Icon";

type ModalProps = {
  show: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  /** Stays at the bottom while the content scrolls. */
  footer?: ReactNode;
  /** It asks about Back itself, so that does not close it. */
  isAboutLeaving?: boolean;
};

/** A menu gives the keyboard back to its button when it closes, a moment after the dialog that it opened had it. */
const MENU_CLOSED = 50;

/** A dialog in the middle of the screen, or a sheet from the bottom on phones. */
export default function Modal({
  show,
  onClose,
  title,
  children,
  footer,
  isAboutLeaving,
}: ModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  useSecondTap(show);
  useBackCloses(show && !isAboutLeaving, onClose);
  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(() => {
      if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
    }, MENU_CLOSED);
    return () => clearTimeout(timer);
  }, [show]);

  return (
    <Dialog open={show} onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-scrim" />
      <div className="fixed inset-0 flex items-end justify-center md:items-center md:p-4">
        <DialogPanel
          ref={panel}
          tabIndex={-1}
          className="relative flex max-h-[92dvh] w-full flex-col rounded-t-sheet bg-surface pb-[env(safe-area-inset-bottom)] text-ink shadow-float outline-none focus-visible:ring-0 focus-visible:ring-offset-0 md:max-w-[440px] md:rounded-sheet"
        >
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
          <div className="relative min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-2.5">{children}</div>
          {footer && (
            <div className="flex flex-shrink-0 justify-end gap-2 px-5 pb-5 pt-1">{footer}</div>
          )}
        </DialogPanel>
      </div>
    </Dialog>
  );
}
