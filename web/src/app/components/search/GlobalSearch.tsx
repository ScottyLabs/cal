"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Dialog, DialogBackdrop, DialogPanel } from "@headlessui/react";
import { useIsMobile } from "../../hooks/useIsMobile";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import SearchPanel, { LABEL } from "./SearchPanel";

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/u.test(target.tagName));

const never = () => () => undefined;

/** "Cmd K" as a Mac writes it, and "Ctrl K" elsewhere. */
const useShortcut = () =>
  useSyncExternalStore(
    never,
    () => (/Mac|iPhone|iPad/u.test(navigator.platform) ? "\u2318K" : "Ctrl K"),
    () => "",
  );

/** Finds courses, clubs and events from any page. A box in the sidebar, an icon on a phone. */
export default function GlobalSearch() {
  const [isOpen, setIsOpen] = useState(false);
  const isMobile = useIsMobile();
  const shortcut = useShortcut();
  const open = () => setIsOpen(true);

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
      {isMobile ? (
        <Button variant="quiet" size="icon" aria-label={LABEL} onClick={open}>
          <Icon name="search" size={19} />
        </Button>
      ) : (
        <button
          type="button"
          onClick={open}
          aria-label={LABEL}
          className="flex h-[34px] w-full items-center gap-2 rounded-[7px] bg-fill px-2.5 text-muted"
        >
          <Icon name="search" />
          Search
          <kbd className="ml-auto font-sans text-[11px] font-medium text-faint">{shortcut}</kbd>
        </button>
      )}
      <Dialog
        open={isOpen}
        onClose={() => setIsOpen(false)}
        aria-label="Search"
        className="relative z-50"
      >
        <DialogBackdrop className="fixed inset-0 bg-[rgb(10_10_14/0.28)]" />
        <div className="fixed inset-x-0 top-[12vh] flex justify-center max-md:top-2.5">
          <DialogPanel className="palette w-[580px] overflow-hidden rounded-[10px] bg-surface text-ink shadow-float max-md:w-[calc(100vw-20px)]">
            <SearchPanel onClose={() => setIsOpen(false)} />
          </DialogPanel>
        </div>
      </Dialog>
    </>
  );
}
