"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiCompass, FiHome } from "react-icons/fi";

const TABS = [
  { href: "/", label: "Home", Icon: FiHome },
  { href: "/explore", label: "Explore", Icon: FiCompass },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Pages"
      className="flex flex-shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {TABS.map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className="flex h-14 flex-1 flex-col items-center justify-center gap-1 text-xs text-muted focus-visible:ring-inset aria-[current=page]:font-medium aria-[current=page]:text-ink"
        >
          <Icon aria-hidden size={20} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
