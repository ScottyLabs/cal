import { type ReactNode, useEffect, useRef } from "react";

type Props = {
  children: ReactNode;
  /** A `PanelFooter`, which stays in sight below what scrolls. */ footer?: ReactNode;
};

/** What a panel holds. It scrolls, and its footer does not. */
export default function PanelBody({ children, footer }: Props) {
  return (
    <div className="flex h-full flex-col">
      <div className="relative no-scrollbar min-h-0 flex-1 scroll-pt-14 overflow-y-auto px-5 pb-7 pt-[17px] max-md:px-[18px] max-md:pb-10">
        {children}
      </div>
      {footer}
    </div>
  );
}

const DOUBLE_CLICK = 500;

type FooterProps = {
  /** A sentence above the buttons. */
  note?: ReactNode;
  /** What the buttons are for, where they change. The second half of a double click is not for the next ones in the same place. */
  of?: string;
  children: ReactNode;
};

/** The main action of a panel, with what else can be done. */
export function PanelFooter({ note, of, children }: FooterProps) {
  const since = useRef(0);
  useEffect(() => {
    since.current = performance.now();
  }, [of]);
  return (
    <div
      className="flex-shrink-0 border-t border-line px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 max-md:px-[18px]"
      onClickCapture={(e) => {
        // The keyboard has no `detail`.
        if (e.detail > 0 && performance.now() - since.current < DOUBLE_CLICK) e.stopPropagation();
      }}
    >
      {note && (
        <p role="status" className="mb-3">
          {note}
        </p>
      )}
      <div className="flex gap-2">{children}</div>
    </div>
  );
}
