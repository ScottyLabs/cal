"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FiX } from "react-icons/fi";
import { useCalendar } from "~/context/CalendarContext";
import { useIsMobile } from "../hooks/useIsMobile";
import { keyOf, titleOf } from "../utils/session";
import EventCard from "./EventCard";
import Modal from "./Modal";
import Button from "./ui/Button";

const WIDTH = 350;
const GAP = 8;

// Beside the anchor, on its right if there is room, and moved up as far as it needs to fit.
function placeBeside(anchor: DOMRect, height: number) {
  const fitsRight = anchor.right + GAP + WIDTH + GAP <= window.innerWidth;
  return {
    left: fitsRight ? anchor.right + GAP : Math.max(GAP, anchor.left - GAP - WIDTH),
    top: Math.max(GAP, Math.min(anchor.top, window.innerHeight - height - GAP)),
  };
}

const blockOf = (key: string) =>
  [...document.querySelectorAll<HTMLElement>("[data-keys]")].find((element) =>
    element.dataset.keys!.split(" ").includes(key),
  );

/** The card of the open event, next to it. The calendar stays usable: another event opens in its place. */
function DesktopCard() {
  const { selected, select, anchor, ranges } = useCalendar();
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number }>();
  const key = selected && keyOf(selected);

  // Once the week is there: its block may be new, or have moved.
  useLayoutEffect(() => {
    if (!key) return;
    const put = () => {
      const from = blockOf(key)?.getBoundingClientRect() ?? anchor;
      if (from) setPlace(placeBeside(from, panel.current!.offsetHeight));
    };
    put();
    const observer = new ResizeObserver(put);
    observer.observe(panel.current!);
    return () => observer.disconnect();
  }, [key, anchor, ranges]);

  useEffect(() => {
    if (!key) return;
    const opener = document.activeElement as HTMLElement | null;
    panel.current!.focus();
    return () => (blockOf(key) ?? opener)?.focus({ preventScroll: true });
  }, [key]);

  useEffect(() => {
    const isElsewhere = (target: EventTarget | null) =>
      target instanceof Element && !target.closest("[data-keys], [role=dialog], [role=status]");
    const onPointerDown = (e: PointerEvent) => {
      if (isElsewhere(e.target)) select(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role=dialog][aria-modal="true"]'))
        select(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [select]);

  if (!selected) return null;
  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={titleOf(selected)}
      tabIndex={-1}
      style={{ width: WIDTH, maxHeight: `calc(100vh - ${2 * GAP}px)`, ...place }}
      className={`fixed z-40 overflow-y-auto rounded-xl border border-line bg-raised p-5 text-ink shadow-float focus-visible:ring-0 focus-visible:ring-offset-0 ${place ? "" : "invisible"}`}
    >
      <Button
        variant="quiet"
        size="icon"
        aria-label="Close"
        className="absolute right-3 top-3.5"
        onClick={() => select(null)}
      >
        <FiX size={16} />
      </Button>
      <EventCard key={keyOf(selected)} session={selected} onClose={() => select(null)} />
    </div>
  );
}

/** A small card next to the event, or a sheet from the bottom on phones. */
export default function EventPopover() {
  const { selected, select } = useCalendar();
  const isMobile = useIsMobile();
  if (!selected) return null;
  if (!isMobile) return <DesktopCard />;
  return (
    <Modal show onClose={() => select(null)}>
      <EventCard key={keyOf(selected)} session={selected} onClose={() => select(null)} />
    </Modal>
  );
}
