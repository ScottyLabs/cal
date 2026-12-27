"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { useOpen } from "../../hooks/useOpen";
import Button from "../ui/Button";
import Icon from "../ui/Icon";

type Props = { label: string; children: ReactNode };

/** What is open, beside the page. */
export default function Panel({ label, children }: Props) {
  const { close } = useOpen();
  const panel = useRef<HTMLElement>(null);

  // The keyboard goes where the eye goes, and back when it closes.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    // Something to write in has it already.
    if (!panel.current?.contains(opener)) panel.current?.focus({ preventScroll: true });
    return () => {
      // Someone who has gone on to something else stays there.
      const isLost = !document.activeElement || document.activeElement === document.body;
      if (isLost && opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector('[role="dialog"]'))
        close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close]);

  return (
    <section
      ref={panel}
      tabIndex={-1}
      aria-label={label}
      className="relative h-full focus-visible:ring-0 focus-visible:ring-offset-0"
    >
      <Button
        variant="faint"
        size="icon"
        aria-label="Close"
        className="absolute right-2 top-2.5 z-10 bg-surface"
        onClick={close}
      >
        <Icon name="close" />
      </Button>
      <div className="relative no-scrollbar h-full overflow-y-auto px-5 pb-7 pt-4 max-md:px-[18px] max-md:pb-10">
        {children}
      </div>
    </section>
  );
}
