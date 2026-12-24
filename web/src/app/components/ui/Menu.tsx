import type { ReactNode } from "react";
import Link from "next/link";
import { MenuItem as HeadlessItem, MenuItems as HeadlessItems } from "@headlessui/react";

type PanelProps = { children: ReactNode; align?: "start" | "end" };

/** The panel of a Headless UI `Menu`, in line with the start or end of its button. */
export function MenuItems({ children, align = "end" }: PanelProps) {
  return (
    <HeadlessItems
      anchor={{ to: `bottom ${align}`, gap: 6, padding: 8 }}
      className="z-50 min-w-44 rounded-sheet bg-raised p-1 shadow-float outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
    >
      {children}
    </HeadlessItems>
  );
}

export function MenuDivider() {
  return <div className="mx-2.5 my-1 border-t border-line" />;
}

const itemClass = (danger: boolean) =>
  `flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-left max-md:py-[11px] data-[focus]:bg-fill ${danger ? "text-now" : "text-ink"}`;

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
