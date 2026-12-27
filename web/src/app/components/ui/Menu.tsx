import type { MouseEvent, ReactNode } from "react";
import Link from "next/link";
import {
  MenuHeading,
  MenuItem as HeadlessItem,
  MenuItems as HeadlessItems,
  MenuSection,
} from "@headlessui/react";

type PanelProps = { children: ReactNode; to?: "bottom end" | "bottom start" | "top start" };

/** The panel of a Headless UI `Menu`, on a side of its button and in line with its start or end. */
export function MenuItems({ children, to = "bottom end" }: PanelProps) {
  return (
    <HeadlessItems
      anchor={{ to, gap: 6, padding: 8 }}
      className="z-50 min-w-44 rounded-sheet bg-raised p-1 shadow-float outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
    >
      {children}
    </HeadlessItems>
  );
}

export function MenuDivider() {
  return <div className="mx-2.5 my-1 border-t border-line" />;
}

/** Items that belong together, under a line when others are above them. */
export function MenuGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <MenuSection className="relative mt-1 pt-1 before:absolute before:inset-x-2.5 before:top-0 before:border-t before:border-line first:mt-0 first:pt-0 first:before:hidden">
      {title && (
        <MenuHeading className="px-2.5 pb-0.5 pt-1.5 text-12 leading-4 text-faint">
          {title}
        </MenuHeading>
      )}
      {children}
    </MenuSection>
  );
}

const itemClass = (danger: boolean) =>
  `flex w-full items-center gap-2 rounded-control px-2.5 py-1.5 text-left max-md:py-[11px] data-[focus]:bg-fill ${danger ? "text-now" : "text-ink"}`;

type ItemProps = {
  children: ReactNode;
  /** How it is now, at the end in gray. */
  note?: ReactNode;
  danger?: boolean;
} & (
  | {
      /** The menu stays open after `preventDefault`. */ onClick: (e: MouseEvent) => void;
      href?: never;
      isNewTab?: never;
    }
  | { href: string; isNewTab?: boolean; onClick?: never }
);

export function MenuItem(props: ItemProps) {
  const { children, note, danger = false, onClick, href, isNewTab } = props;
  const content = (
    <>
      {children}
      {note && (
        <>
          {" "}
          <span className="ml-auto min-w-0 truncate pl-3 text-muted">{note}</span>
        </>
      )}
    </>
  );
  return (
    <HeadlessItem>
      {href ? (
        <Link
          href={href}
          className={itemClass(danger)}
          {...(isNewTab && { target: "_blank", rel: "noopener noreferrer" })}
        >
          {content}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={itemClass(danger)}>
          {content}
        </button>
      )}
    </HeadlessItem>
  );
}
