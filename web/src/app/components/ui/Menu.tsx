import type { ReactNode } from "react";
import Link from "next/link";
import { MenuItem as HeadlessItem, MenuItems as HeadlessItems } from "@headlessui/react";

type PanelProps = { children: ReactNode; align?: "start" | "end" };

/** The panel of a Headless UI `Menu`, in line with the start or end of its button. */
export function MenuItems({ children, align = "end" }: PanelProps) {
  return (
    <HeadlessItems
      anchor={{ to: `bottom ${align}`, gap: 6, padding: 8 }}
      className="z-50 min-w-44 rounded-xl border border-line bg-raised p-1 shadow-float outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
    >
      {children}
    </HeadlessItems>
  );
}

const itemClass = (danger: boolean) =>
  `flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm max-md:py-3 data-[focus]:bg-fill ${danger ? "text-danger-text" : "text-ink"}`;

type ItemProps = { children: ReactNode; danger?: boolean } & (
  | { onClick: () => void; href?: never }
  | { href: string; onClick?: never }
);

export function MenuItem({ children, danger = false, onClick, href }: ItemProps) {
  return (
    <HeadlessItem>
      {href ? (
        <Link href={href} className={itemClass(danger)}>
          {children}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={itemClass(danger)}>
          {children}
        </button>
      )}
    </HeadlessItem>
  );
}
