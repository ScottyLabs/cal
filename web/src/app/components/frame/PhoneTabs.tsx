"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "../ui/Icon";
import { hrefFrom, PLACES, placeOf } from "./places";

export default function PhoneTabs() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="flex flex-shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {PLACES.map(({ href, label, icon }) => (
        <Link
          key={href}
          href={hrefFrom(pathname, href)}
          // With all of the page, so that it opens at once, and without a connection.
          prefetch
          aria-current={placeOf(pathname) === href ? "page" : undefined}
          className="flex h-[58px] flex-1 flex-col items-center justify-center gap-1 text-11 font-medium leading-3 text-faint focus-visible:ring-inset aria-[current=page]:text-ink"
        >
          <Icon name={icon} size={20} strokeWidth={placeOf(pathname) === href ? 2 : 1.5} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
