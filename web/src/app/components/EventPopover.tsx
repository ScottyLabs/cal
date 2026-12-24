"use client";

import { ReactNode } from "react";
import { Dialog, DialogPanel } from "@headlessui/react";
import { FiX } from "react-icons/fi";
import Button from "./ui/Button";

type EventPopoverProps = {
  anchor: DOMRect;
  onClose: () => void;
  children: ReactNode;
};

const WIDTH = 360;
const MAX_HEIGHT = 420;
const GAP = 8;

// Beside the anchor, on its right if there is room. It lines up with the anchor's top and grows down, or with its bottom and grows up.
function placeBeside(anchor: DOMRect) {
  const fitsRight = anchor.right + GAP + WIDTH + GAP <= window.innerWidth;
  const fitsBelow = anchor.top + MAX_HEIGHT + GAP <= window.innerHeight;
  return {
    left: fitsRight ? anchor.right + GAP : Math.max(GAP, anchor.left - GAP - WIDTH),
    ...(fitsBelow
      ? { top: Math.max(GAP, anchor.top) }
      : { bottom: Math.max(GAP, window.innerHeight - Math.max(anchor.bottom, MAX_HEIGHT + GAP)) }),
  };
}

/** A small dialog next to what was clicked. The calendar behind it stays readable. */
export default function EventPopover({ anchor, onClose, children }: EventPopoverProps) {
  return (
    <Dialog open onClose={onClose} className="relative z-50">
      <DialogPanel
        transition
        style={{ width: WIDTH, maxHeight: MAX_HEIGHT, ...placeBeside(anchor) }}
        className="fixed overflow-y-auto rounded-xl border border-line bg-raised p-5 text-ink shadow-float transition duration-150 ease-out data-[closed]:translate-y-1 data-[closed]:opacity-0"
      >
        <Button
          variant="quiet"
          size="icon"
          aria-label="Close"
          className="absolute right-3 top-3.5"
          onClick={onClose}
        >
          <FiX size={16} />
        </Button>
        {children}
      </DialogPanel>
    </Dialog>
  );
}
