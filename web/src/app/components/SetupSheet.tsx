import { type ReactNode, useEffect, useRef } from "react";

type Props = { children: ReactNode; /** Stays in sight below what scrolls. */ footer: ReactNode };

export default function SetupSheet({ children, footer }: Props) {
  return (
    <div className="flex h-full flex-col">
      <div className="relative no-scrollbar min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-3.5 max-md:px-[18px]">
        {children}
      </div>
      {footer}
    </div>
  );
}

const DOUBLE_CLICK = 500;

/** The buttons of a step, or of what else `of` says. The second half of a double click is not for the next ones in the same place. */
export function Footer({ of, children }: { of: string; children: ReactNode }) {
  const since = useRef(0);
  useEffect(() => {
    since.current = performance.now();
  }, [of]);
  return (
    <div
      className="flex flex-shrink-0 gap-2 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 max-md:px-[18px]"
      onClickCapture={(e) => {
        // The keyboard has no `detail`.
        if (e.detail > 0 && performance.now() - since.current < DOUBLE_CLICK) e.stopPropagation();
      }}
    >
      {children}
    </div>
  );
}
