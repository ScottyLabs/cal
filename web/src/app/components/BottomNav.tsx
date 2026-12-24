"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiBookOpen, FiCalendar, FiStar, FiUsers } from "react-icons/fi";

const TABS = [
  { href: "/", label: "Calendar", Icon: FiCalendar },
  { href: "/courses", label: "Courses", Icon: FiBookOpen },
  { href: "/clubs", label: "Clubs", Icon: FiUsers },
  { href: "/events", label: "Events", Icon: FiStar },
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
          aria-current={`/${pathname.split("/")[1]}` === href ? "page" : undefined}
          className="flex h-14 flex-1 flex-col items-center justify-center gap-1 text-xs text-muted focus-visible:ring-inset aria-[current=page]:font-medium aria-[current=page]:text-ink"
        >
          <Icon aria-hidden size={20} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
