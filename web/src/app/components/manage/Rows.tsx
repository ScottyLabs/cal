import type { ReactNode } from "react";

/** "a, b and c" */
export const list = (items: string[]) => new Intl.ListFormat("en-GB").format(items);

/** A list divided by thin lines, which is not there when it is empty. */
export default function Rows({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line border-y border-line empty:hidden">{children}</ul>;
}
