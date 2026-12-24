import type { ReactNode } from "react";
import Link from "next/link";
import { type Open, pathOf } from "../../utils/open";

/** From a panel to the page of what is in it. */
export default function PageLink({ to, children }: { to: Open; children: ReactNode }) {
  return (
    <p className="mt-3">
      <Link
        href={pathOf(to)!}
        className="rounded font-medium text-muted underline-offset-[3px] hover:text-ink hover:underline max-md:py-3"
      >
        {children}
      </Link>
    </p>
  );
}
