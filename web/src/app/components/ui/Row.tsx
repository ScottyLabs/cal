import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import type { Open } from "../../utils/open";
import { hostStyle } from "../../utils/orgColors";
import OpenLink from "../OpenLink";

/** A list divided by thin lines, which is not there when it is empty. */
export const Rows = (props: ComponentProps<"ul">) => (
  <ul className="divide-y divide-line border-y border-line empty:hidden" {...props} />
);

/** As large as its row. What else there is to click on lies above it. */
const LINK =
  "block rounded after:absolute after:inset-0 after:rounded after:ring-ink focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:after:ring-2";

function Text({ to, children }: { to?: Open | string; children: ReactNode }) {
  if (!to) return children;
  if (typeof to !== "string") {
    return (
      <OpenLink to={to} className={LINK}>
        {children}
      </OpenLink>
    );
  }
  return (
    <Link href={to} className={LINK}>
      {children}
    </Link>
  );
}

type Props = Omit<ComponentProps<"li">, "title"> & {
  /** In a column of its own: the time, a `DateMark` or a building. */
  when?: ReactNode;
  /** The logo of a club, or a small poster. */
  mark?: ReactNode;
  title: ReactNode;
  /** What it opens, or the address of a page. */
  to?: Open | string;
  /** The one thing to do with it. */
  end?: ReactNode;
  /** Buttons that have no room at its end. */
  below?: ReactNode;
  /** The color of its host, which fills it when the person goes. */
  fill?: string;
  /** What it leads to is open, or pointed at. */
  isOpen?: boolean;
  /** Time with nothing in it. */
  isFree?: boolean;
  /** In a list divided by lines, where it is as wide as the text around it. */
  isFlush?: boolean;
  /** The lines under the title. */
  children?: ReactNode;
};

/** One thing in a list. */
export default function Row(props: Props) {
  const { when, mark, title, to, end, below, fill, isOpen, isFree, isFlush, children, ...item } =
    props;
  let look = `text-muted ${isOpen ? "bg-fill" : to ? "hover:bg-fill" : ""}`;
  if (fill) look = "host-tint";
  if (isFree) look += " outline-dashed outline-1 -outline-offset-1 outline-line-strong";
  if (isFlush) look = `text-muted ${to ? "hover:text-ink" : ""}`;
  return (
    <li {...item} className="flex">
      {when !== undefined && (
        <div className="w-[50px] flex-shrink-0 whitespace-nowrap pt-[9px] text-12 leading-[18px] text-faint narrow">
          {when}
        </div>
      )}
      <div
        className={`relative flex min-w-0 flex-1 gap-[11px] rounded max-md:min-h-10 ${isFlush ? "py-2.5" : `py-2 pl-2.5 ${end ? "" : "pr-2.5"}`} ${look}`}
        style={fill ? hostStyle(fill) : undefined}
      >
        {mark}
        <div className="min-w-0 flex-1 break-words text-13 leading-4 max-md:text-14 max-md:leading-[17px]">
          <Text to={to}>
            <span
              className={`block text-14 font-semibold leading-[17px] max-md:text-15 max-md:leading-[18px] ${fill ? "" : "text-ink"}`}
            >
              <bdi>{title}</bdi>
            </span>
            <span
              className={`block ${fill ? "[color:color-mix(in_oklab,currentColor_85%,transparent)]" : ""}`}
            >
              {children}
            </span>
          </Text>
          {below && <div className="relative mt-2">{below}</div>}
        </div>
        {end && <div className="relative flex-shrink-0 self-center">{end}</div>}
      </div>
    </li>
  );
}
