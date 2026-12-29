import { useCallback, useState } from "react";
import Linked from "./Linked";
import { quietLink } from "./links";

/** What someone wrote, folded after some lines. */
export default function Folded({ text, isShort }: { text: string; isShort?: boolean }) {
  const fold = isShort ? "line-clamp-3" : "line-clamp-[10]";
  const [isLong, setIsLong] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const measure = useCallback((element: HTMLElement | null) => {
    // The room to tap a link in the last line reaches a little below it.
    if (element) setIsLong(element.scrollHeight > element.clientHeight + 14);
  }, []);

  return (
    <>
      <p
        ref={measure}
        className={`whitespace-pre-line break-words [text-wrap:pretty] ${isOpen ? "" : fold}`}
      >
        {/* Folded, an empty line would be one less to read. */}
        <Linked text={isOpen ? text : text.replaceAll(/\n\s*\n/gu, "\n")} />
      </p>
      {isLong && (
        <button
          type="button"
          aria-expanded={isOpen}
          className={`${quietLink} mt-1 text-14 leading-5`}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? "Show less" : "Show more"}
        </button>
      )}
    </>
  );
}
