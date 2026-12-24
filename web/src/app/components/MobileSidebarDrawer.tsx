"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogBackdrop, DialogPanel, DialogTitle } from "@headlessui/react";
import { FiX } from "react-icons/fi";
import Button from "./ui/Button";

const SWIPE = 60;

type MobileSidebarDrawerProps = { title?: string; children: ReactNode };

/** The left pane on phones. The menu button in the navbar opens it with a "toggleMobileSidebar" event. */
export default function MobileSidebarDrawer({
  title = "My schedule",
  children,
}: MobileSidebarDrawerProps) {
  const [open, setOpen] = useState(false);
  const touch = useRef({ x: 0, y: 0 });
  const close = () => setOpen(false);

  useEffect(() => {
    const toggle = () => setOpen((prev) => !prev);
    window.addEventListener("toggleMobileSidebar", toggle);
    // The create form opens in the navbar, behind this drawer.
    window.addEventListener("createSchedule", close);
    return () => {
      window.removeEventListener("toggleMobileSidebar", toggle);
      window.removeEventListener("createSchedule", close);
    };
  }, []);

  return (
    <Dialog open={open} onClose={close} className="relative z-50">
      <DialogBackdrop
        transition
        className="fixed inset-0 bg-black/30 transition-opacity duration-150 data-[closed]:opacity-0 dark:bg-black/60"
      />
      <DialogPanel
        transition
        className="fixed inset-y-0 left-0 flex w-[85%] max-w-sm flex-col bg-surface pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pt-[env(safe-area-inset-top)] text-ink shadow-float transition-transform duration-150 data-[closed]:-translate-x-full"
        onTouchStart={({ touches }) => {
          touch.current = { x: touches[0]!.clientX, y: touches[0]!.clientY };
        }}
        onTouchEnd={({ changedTouches }) => {
          const left = touch.current.x - changedTouches[0]!.clientX;
          const vertical = Math.abs(touch.current.y - changedTouches[0]!.clientY);
          if (left > SWIPE && left > 2 * vertical) close();
        }}
        // A link can lead to the page that is already open.
        onClick={(event) => {
          if ((event.target as Element).closest("a:not([target])")) close();
        }}
      >
        <div className="flex flex-shrink-0 items-center justify-between border-b border-line py-1.5 pl-4 pr-2">
          <DialogTitle className="text-base font-medium">{title}</DialogTitle>
          <Button variant="quiet" className="!h-11 !w-11 !px-0" aria-label="Close" onClick={close}>
            <FiX size={18} />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </DialogPanel>
    </Dialog>
  );
}
