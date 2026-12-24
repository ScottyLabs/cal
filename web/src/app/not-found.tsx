import Link from "next/link";

import { buttonClass } from "@components/ui/Button";

export default function NotFound() {
  return (
    <div className="px-4 py-6 md:px-6">
      <h1 className="text-xl font-medium">Page not found</h1>
      <p className="mt-1 text-sm text-muted">The link may be old, or the address mistyped.</p>
      <div className="mt-4 flex gap-2">
        <Link href="/" className={buttonClass()}>
          Home
        </Link>
        <Link href="/explore" className={buttonClass()}>
          Explore
        </Link>
      </div>
    </div>
  );
}
