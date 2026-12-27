import type { ReactNode } from "react";
import Link from "next/link";
import { type Open, pathOf } from "../../utils/open";
import { quietLink } from "../ui/links";

/** From a panel to the page of what is in it. */
export default function PageLink({ to, children }: { to: Open; children: ReactNode }) {
  return (
    <p className="mt-3">
      <Link href={pathOf(to)!} className={quietLink}>
        {children}
      </Link>
    </p>
  );
}
