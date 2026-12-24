"use client";

import { useEffect } from "react";
import Link from "next/link";

import Button, { buttonClass } from "@components/ui/Button";

type Props = { error: Error & { digest?: string }; reset: () => void };

export default function ErrorPage({ error, reset }: Props) {
  useEffect(() => console.error(error), [error]);

  return (
    <div role="alert" className="px-4 py-6 md:px-6">
      <h1 className="text-xl font-medium">This page stopped working</h1>
      <p className="mt-1 text-sm text-muted">Your schedule and saved events are safe.</p>
      <div className="mt-4 flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <Link href="/" className={buttonClass()}>
          Home
        </Link>
      </div>
    </div>
  );
}
