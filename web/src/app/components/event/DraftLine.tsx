import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import Fact from "../ui/Fact";
import type { IconName } from "../ui/Icon";
import { nameLink } from "../ui/links";

/** For a number, a link or any other text in a line that is open. */
export const INPUT =
  "min-w-0 rounded-control bg-fill px-2.5 py-[7px] text-14 text-ink placeholder:text-faint aria-[invalid=true]:shadow-invalid max-md:min-h-10 max-md:text-16";

export type LineState = {
  isOpen: boolean;
  /** Something in it has to be put right, so it stays open. */
  hasError: boolean;
  onToggle: (isOpen: boolean) => void;
};

type Props = LineState & {
  icon: IconName;
  /** What it is about, for screen readers. */
  label: string;
  /** How it is. */
  text: ReactNode;
  /** Off while there is nothing yet, and the text says what to add. */
  isSet?: boolean;
  /** At the end of the line: the one thing that is done most. */
  end?: ReactNode;
  /** More about how it is, also while it is closed. */
  notes?: ReactNode;
  /** What changes it. */
  children: ReactNode;
};

/** One thing about the event being written, in a line. It opens in place, and Enter or Escape closes it. */
export default function DraftLine(props: Props) {
  const { icon, label, text, isSet = true, end, notes, children } = props;
  const { isOpen, hasError, onToggle } = props;
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLButtonElement>(null);

  // One above it may have closed, which moves it.
  useEffect(() => {
    if (isOpen) box.current?.scrollIntoView({ block: "nearest" });
  }, [isOpen]);

  // What the keyboard was on can be gone: the field of a line that closes, or a button that has done its work.
  const hadFocus = useRef(false);
  useEffect(() => {
    if (!hadFocus.current || document.activeElement !== document.body) return;
    line.current?.focus({ preventScroll: true });
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (!isOpen || e.defaultPrevented || e.nativeEvent.isComposing) return;
    // Menus in it are elsewhere on the page.
    if (!box.current?.contains(e.target as Node)) return;
    const isField = e.target instanceof HTMLInputElement;
    // In a field it would send the form.
    if (e.key === "Enter" && isField) e.preventDefault();
    const isDone = e.key === "Escape" || (e.key === "Enter" && isField);
    if (!isDone || hasError) return;
    e.preventDefault();
    onToggle(false);
  };

  return (
    <div
      ref={box}
      role="presentation"
      className="scroll-my-4"
      onKeyDown={onKeyDown}
      onFocus={() => (hadFocus.current = true)}
      onBlur={(e) => (hadFocus.current = !!e.currentTarget.contains(e.relatedTarget))}
    >
      <Fact icon={icon}>
        <div className="flex items-start gap-3">
          <button
            ref={line}
            type="button"
            aria-expanded={isOpen}
            aria-label={
              isSet && typeof text === "string" && text !== label ? `${label}: ${text}` : undefined
            }
            className={`tap min-w-0 flex-1 break-words text-left ${isSet ? `${nameLink} font-semibold text-ink` : "rounded font-medium hover:text-ink"}`}
            onClick={() => onToggle(!isOpen)}
          >
            {text}
          </button>
          {end}
        </div>
        {notes}
        {isOpen && <div className="pb-1.5 pt-2.5">{children}</div>}
      </Fact>
    </div>
  );
}

/** One thing in a line that is open, and at its end how it is set. */
export const Setting = ({ name, children }: { name: ReactNode; children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
    <span className="font-medium">{name}</span>
    <span className="ml-auto flex flex-wrap items-center gap-2">{children}</span>
  </div>
);

/** What has to be put right, under its field. */
export function Problem({ id, children }: { id: string; children?: string }) {
  return (
    children && (
      <p id={id} className="mt-1.5 text-now">
        {children}
      </p>
    )
  );
}

/** Says so of its field. */
export const describedBy = (id: string, error?: string) =>
  ({ "aria-invalid": error ? true : undefined, "aria-describedby": error && id }) as const;
