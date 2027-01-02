import Link from "next/link";
import { buttonClass } from "@components/ui/Button";

export default function NotFound() {
  return (
    <div className="px-5 py-8 max-md:px-[18px] md:px-10 md:py-12">
      {/* Also when a page finds out in the browser that it is not there. */}
      <title>Page not found | CMU Cal</title>
      <p aria-hidden className="num text-[120px] leading-[0.85] tracking-tighter md:text-[200px]">
        404
      </p>
      <h1 className="title mt-5">Page not found</h1>
      <p className="mt-1 text-muted">
        The link may be old or incorrect. An event that ended long ago, or was deleted, has no page.
      </p>
      <Link href="/" className={`${buttonClass({ variant: "primary" })} mt-5`}>
        Go to calendar
      </Link>
    </div>
  );
}
