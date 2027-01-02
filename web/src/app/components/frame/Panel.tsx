"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { openedFrom, useOpen } from "../../hooks/useOpen";
import Button from "../ui/Button";
import Icon from "../ui/Icon";

type Props = { label: string; children: ReactNode };

/** What is open, beside the page. A `PanelBody` in it scrolls. */
export default function Panel({ label, children }: Props) {
  const { close } = useOpen();
  const panel = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);

  // The keyboard goes where the eye goes, and back when it closes.
  useEffect(() => {
    // Something to write in has it already.
    if (!panel.current?.contains(document.activeElement)) {
      panel.current?.focus({ preventScroll: true });
    }
    return () => {
      const opener = openedFrom();
      // Someone who has gone on to something else stays there.
      const isLost = !document.activeElement || document.activeElement === document.body;
      if (!isLost || !opener) return;
      if (opener.isConnected) return opener.focus({ preventScroll: true });
      // The day comes back in place of the panel, with the same link in it.
      const link = opener.getAttribute("href");
      if (link) {
        setTimeout(() =>
          document
            .querySelector<HTMLElement>(`a[href="${CSS.escape(link)}"]`)
            ?.focus({ preventScroll: true }),
        );
      } else document.querySelector<HTMLElement>("#main")?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector('[role="dialog"]')) {
        return;
      }
      // The dialog that this can open would close with it.
      e.preventDefault();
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
      className="panel relative h-full focus-visible:ring-0 focus-visible:ring-offset-0"
      onScrollCapture={(e) => {
        const { clientWidth, scrollTop } = e.target as HTMLElement;
        // Lists and fields in it scroll too.
        if (clientWidth < e.currentTarget.clientWidth) return;
        head.current!.style.height = `${scrollTop}px`;
        e.currentTarget.toggleAttribute("data-scrolled", scrollTop > 0);
      }}
    >
      {/* What scrolls ends below the button, and does not go on beside it. */}
      <div
        ref={head}
        className="absolute inset-x-0 top-0 z-20 max-h-[46px] bg-surface max-md:max-h-[54px]"
      />
      <Button
        variant="faint"
        size="icon"
        aria-label="Close"
        className="absolute right-2 top-2.5 z-20"
        onClick={close}
      >
        <Icon name="close" />
      </Button>
      {children}
    </section>
  );
}
