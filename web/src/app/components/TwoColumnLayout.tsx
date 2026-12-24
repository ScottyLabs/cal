"use client";

import { ReactNode, useLayoutEffect, useState, type KeyboardEvent, type PointerEvent } from "react";

const MIN_WIDTH = 280;
const MAX_WIDTH = 600;
const DEFAULT_WIDTH = 380;
const STEP = 20;
const STORAGE_KEY = "paneWidth";

interface TwoColumnLayoutProps {
  leftContent: ReactNode;
  rightContent: ReactNode;
}

export default function TwoColumnLayout({ leftContent, rightContent }: TwoColumnLayoutProps) {
  const [width, setWidth] = useState(DEFAULT_WIDTH);

  useLayoutEffect(() => {
    setWidth(Number(localStorage.getItem(STORAGE_KEY)) || DEFAULT_WIDTH);
  }, []);

  const resize = (wanted: number) => {
    const next = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, wanted));
    setWidth(next);
    localStorage.setItem(STORAGE_KEY, String(next));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    resize(e.clientX - e.currentTarget.parentElement!.getBoundingClientRect().left);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowLeft") resize(width - STEP);
    else if (e.key === "ArrowRight") resize(width + STEP);
  };

  return (
    <div className="flex h-full w-full">
      <aside style={{ width }} className="max-w-[45%] flex-shrink-0 overflow-y-auto">
        {leftContent}
      </aside>

      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label="Resize the list"
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        aria-valuenow={width}
        className="group relative z-20 -mx-1.5 w-3 flex-shrink-0 cursor-col-resize touch-none focus-visible:ring-0 focus-visible:ring-offset-0"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={onKeyDown}
        onDoubleClick={() => resize(DEFAULT_WIDTH)}
      >
        <div className="absolute inset-y-0 left-1/2 w-px bg-line transition-colors group-hover:bg-muted group-focus-visible:w-0.5 group-focus-visible:bg-accent group-active:bg-muted" />
        <div className="absolute left-1/2 top-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:bg-accent group-focus-visible:opacity-100" />
      </div>

      <section className="isolate min-w-0 flex-1">{rightContent}</section>
    </div>
  );
}
