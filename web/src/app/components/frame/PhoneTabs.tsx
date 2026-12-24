"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PLACES, placeOf } from "./places";

export default function PhoneTabs() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="flex flex-shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {PLACES.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={placeOf(pathname) === href ? "page" : undefined}
          className="flex h-[58px] flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium leading-3 text-faint focus-visible:ring-inset aria-[current=page]:text-ink"
        >
          <Icon aria-hidden size={20} strokeWidth={placeOf(pathname) === href ? 2.25 : 1.75} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
