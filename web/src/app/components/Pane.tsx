"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { FiChevronLeft } from "react-icons/fi";
import { useRememberedScroll } from "../hooks/useRemembered";

export const TABS = [
  { href: "/courses", label: "Courses" },
  { href: "/clubs", label: "Clubs" },
  { href: "/events", label: "Events" },
] as const;

type PaneProps = {
  title: (typeof TABS)[number]["label"];
  /** Stays above the list: a search box, a filter. */
  header?: ReactNode;
  children: ReactNode;
};

/** One of the three lists beside the calendar. Phones switch between them at the bottom of the screen. */
export default function Pane({ title, header, children }: PaneProps) {
  const scroll = useRememberedScroll(`pane.${title}`);
  return (
    <div className="flex h-full flex-col">
      <header className="flex-shrink-0 px-4 pb-3 pt-4 md:px-6 md:pt-[18px]">
        <h1 className="text-xl font-medium md:sr-only">{title}</h1>
        <nav aria-label="Lists" className="flex gap-5 text-xl font-medium max-md:hidden">
          {TABS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={label === title ? "page" : undefined}
              className="rounded text-muted transition-colors hover:text-ink aria-[current=page]:text-ink"
            >
              {label}
            </Link>
          ))}
        </nav>
        {header && <div className="mt-3">{header}</div>}
      </header>
      <div {...scroll} className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 md:px-6">
        {children}
      </div>
    </div>
  );
}

type DetailPaneProps = { back: (typeof TABS)[number]["label"]; children: ReactNode };

/** The page of one course or club, with the way back to its list. */
export function DetailPane({ back, children }: DetailPaneProps) {
  return (
    <div className="h-full overflow-y-auto px-4 pb-6 pt-2 md:px-6 md:pt-4">
      <Link
        href={TABS.find(({ label }) => label === back)!.href}
        className="-ml-1 mb-2 inline-flex items-center gap-1 rounded text-[13px] text-muted hover:text-ink max-md:py-3"
      >
        <FiChevronLeft size={16} aria-hidden />
        {back}
      </Link>
      {children}
    </div>
  );
}

/** Rows under a heading. */
export function ListSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-5 first:mt-0">
      <h2 className="pb-1 text-sm font-medium text-muted">{title}</h2>
      <ul>{children}</ul>
    </section>
  );
}
