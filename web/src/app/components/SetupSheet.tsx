import type { ReactNode } from "react";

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

/** The buttons of a step. */
export const FOOTER =
  "flex flex-shrink-0 gap-2 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 max-md:px-[18px]";
