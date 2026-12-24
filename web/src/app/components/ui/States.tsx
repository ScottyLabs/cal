import type { ReactNode } from "react";
import Button from "./Button";

/** Nothing here yet: what goes here, then how to fill it. */
export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="py-3 text-sm text-muted">
      <p>{children}</p>
      {action && <div className="mt-3 flex gap-2">{action}</div>}
    </div>
  );
}

/** Something failed to load. Says what, and offers another try. */
export function LoadError({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <div role="alert" className="py-3 text-sm">
      <p>{children}</p>
      <Button size="sm" className="mt-3" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/** A grey line where text will be. Size it like the text. */
export function Skeleton({ className }: { className: string }) {
  return <div aria-hidden className={`animate-pulse rounded bg-fill-strong ${className}`} />;
}
