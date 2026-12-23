"use client";

import { ReactNode } from "react";
import { Dialog, DialogBackdrop, DialogPanel } from "@headlessui/react";
import { FiX } from "react-icons/fi";

type EventPopoverProps = {
  anchor: DOMRect;
  onClose: () => void;
  children: ReactNode;
};

const WIDTH = 384;
const MAX_HEIGHT = 320;
const GAP = 8;

// Beside the anchor, on its right if there is room, and high enough that it can grow to MAX_HEIGHT.
function placeBeside(anchor: DOMRect) {
  const fitsRight = anchor.right + GAP + WIDTH + GAP <= window.innerWidth;
  return {
    left: fitsRight ? anchor.right + GAP : Math.max(GAP, anchor.left - GAP - WIDTH),
    top: Math.max(GAP, Math.min(anchor.top, window.innerHeight - GAP - MAX_HEIGHT)),
  };
}

export default function EventPopover({ anchor, onClose, children }: EventPopoverProps) {
  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogBackdrop className="fixed inset-0 bg-black/5 dark:bg-black/20" />
      <DialogPanel
        style={{ width: WIDTH, maxHeight: MAX_HEIGHT, ...placeBeside(anchor) }}
        className="fixed overflow-auto rounded-xl border border-gray-200 bg-white p-5 shadow-lg dark:border-gray-700 dark:bg-gray-900"
      >
        <button
          aria-label="Close"
          className="absolute right-3 top-3 rounded p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          onClick={onClose}
        >
          <FiX size={18} />
        </button>
        {children}
      </DialogPanel>
    </Dialog>
  );
}
