"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogBackdrop, DialogPanel } from "@headlessui/react";
import { FiSearch } from "react-icons/fi";
import SearchPanel, { LABEL } from "./SearchPanel";

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/u.test(target.tagName));

/** Finds courses, clubs and events from any page. A box in the sidebar, an icon in the header of a phone. */
export default function GlobalSearch() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      const slash = e.key === "/" && !isTyping(e.target);
      const commandK = e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey);
      if ((!slash && !commandK) || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      setIsOpen(true);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={LABEL}
        className="flex h-[34px] w-full flex-shrink-0 items-center gap-2 rounded-[7px] bg-fill px-2.5 text-muted transition-colors hover:bg-fill-strong hover:text-ink max-md:h-11 max-md:w-11 max-md:justify-center max-md:bg-transparent"
      >
        <FiSearch aria-hidden className="h-[15px] w-[15px] max-md:h-[19px] max-md:w-[19px]" />
        <span className="max-md:hidden">Search</span>
        <kbd aria-hidden className="ml-auto font-sans text-faint max-md:hidden">
          /
        </kbd>
      </button>
      <Dialog
        open={isOpen}
        onClose={() => setIsOpen(false)}
        aria-label="Search"
        className="relative z-50"
      >
        <DialogBackdrop className="fixed inset-0 bg-black/30 dark:bg-black/60" />
        <DialogPanel className="fixed inset-x-0 top-0 flex h-dvh flex-col bg-raised text-ink md:left-1/2 md:right-auto md:top-[12vh] md:h-auto md:max-h-[76vh] md:w-[580px] md:-translate-x-1/2 md:rounded-[10px] md:shadow-float">
          <SearchPanel onClose={() => setIsOpen(false)} />
        </DialogPanel>
      </Dialog>
    </>
  );
}
