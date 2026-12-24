"use client";

import { useEffect } from "react";
import Link from "next/link";
import Button, { buttonClass } from "@components/ui/Button";

type Props = { error: Error & { digest?: string }; reset: () => void };

export default function ErrorPage({ error, reset }: Props) {
  useEffect(() => console.error(error), [error]);

  return (
    <div role="alert" className="px-5 py-8 max-md:px-[18px] md:px-10 md:py-12">
      <h1 className="title">This page stopped working</h1>
      <p className="mt-1 text-muted">Nothing you saved is lost.</p>
      <div className="mt-5 flex gap-2">
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
        <Link href="/" className={buttonClass()}>
          Calendar
        </Link>
      </div>
    </div>
  );
}
