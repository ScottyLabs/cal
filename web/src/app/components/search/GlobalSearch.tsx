"use client";

import { type FocusEvent, useEffect, useState, useSyncExternalStore } from "react";
import { Dialog, DialogBackdrop, DialogPanel } from "@headlessui/react";
import { useBackCloses } from "../../hooks/useBackCloses";
import { useIsMobile } from "../../hooks/useIsMobile";
import { useSecondTap } from "../../hooks/useSecondTap";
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
  useSecondTap(isOpen);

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

  useBackCloses(isOpen, () => setIsOpen(false));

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
          className="flex h-8 w-full items-center gap-2 rounded-control bg-fill px-2.5 text-muted"
        >
          <Icon name="search" />
          Search
          <kbd aria-hidden className="ml-auto font-sans text-11 font-medium text-muted">
            {shortcut}
          </kbd>
        </button>
      )}
      <Dialog
        open={isOpen}
        onClose={() => setIsOpen(false)}
        aria-label="Search"
        className="relative z-50"
        // On a touch screen it takes the focus itself, and the keyboard stays away.
        onFocus={(e: FocusEvent<HTMLElement>) => {
          if (e.target === e.currentTarget) e.currentTarget.querySelector("input")?.focus();
        }}
      >
        <DialogBackdrop className="fixed inset-0 bg-scrim" />
        <div className="fixed inset-x-0 top-[12vh] flex justify-center max-md:top-2.5">
          <DialogPanel className="palette w-[580px] overflow-hidden rounded-sheet bg-surface text-ink shadow-float max-md:w-[calc(100vw-20px)]">
            <SearchPanel onClose={() => setIsOpen(false)} />
          </DialogPanel>
        </div>
      </Dialog>
    </>
  );
}
