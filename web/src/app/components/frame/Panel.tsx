"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { FiMaximize2, FiX } from "react-icons/fi";
import Link from "next/link";
import { useOpen } from "../../hooks/useOpen";
import { pathOf } from "../../utils/open";
import Button from "../ui/Button";

type Props = { label: string; children: ReactNode };

/** What is open, beside the page: with a way to its own page, if it has one, and a way to close it. */
export default function Panel({ label, children }: Props) {
  const { open, close } = useOpen();
  const panel = useRef<HTMLElement>(null);
  const path = open && pathOf(open);

  // The keyboard goes where the eye goes, and back when it closes.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    // Something to write in has it already.
    if (!panel.current?.contains(opener)) panel.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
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
      <div className="absolute right-2 top-2.5 z-10 flex">
        {path && (
          <Link
            href={path}
            aria-label="Open the full page"
            title="Open the full page"
            className="flex h-8 w-8 items-center justify-center rounded-[7px] text-faint hover:bg-fill hover:text-ink max-md:h-11 max-md:w-11"
          >
            <FiMaximize2 aria-hidden size={14} />
          </Link>
        )}
        <Button
          variant="quiet"
          size="icon"
          aria-label="Close"
          className="max-md:h-11 max-md:w-11"
          onClick={close}
        >
          <FiX aria-hidden size={17} />
        </Button>
      </div>
      <div className="no-scrollbar h-full overflow-y-auto px-5 pb-7 pt-4 max-md:px-[18px] max-md:pb-10">
        {children}
      </div>
    </section>
  );
}
