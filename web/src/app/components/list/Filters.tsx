import { type ComponentProps, type ReactNode, useLayoutEffect, useRef } from "react";
import OneOf from "../ui/OneOf";

/** Of the words in a FilterRow. */
export const FILTER_GAP = "gap-x-[var(--gap,18px)]";

type Props<T extends string> = Omit<ComponentProps<typeof OneOf<T>>, "className">;

/** Between two words, the usual one first. */
const GAPS = [18, 20, 16, 22, 14, 24, 12, 26];
/** So much of a word has to be before the edge, and after it. */
const [SEEN, CUT] = [12, 6];

/** Where there are more words than fit, the gaps are so wide that the edge cuts one. Otherwise nobody sees that there are more. */
function cutAtEdge(row: HTMLElement) {
  const setGap = (gap: number) => row.style.setProperty("--gap", `${gap}px`);
  setGap(GAPS[0]!);
  if (row.scrollWidth <= row.clientWidth) return;
  const isCut = () => {
    const { left, width } = row.getBoundingClientRect();
    const edge = left + width - row.scrollLeft;
    return [...row.querySelectorAll("button")].some((word) => {
      const { left: from, right: to } = word.getBoundingClientRect();
      return from + SEEN < edge && to - CUT > edge;
    });
  };
  const gap = GAPS.find((gap) => {
    setGap(gap);
    return isCut();
  });
  if (!gap) setGap(GAPS[0]!);
}

/** Several groups of them stand in one row. On a phone it scrolls sideways. */
export function FilterRow({ children }: { children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = row.current!;
    const observer = new ResizeObserver(() => cutAtEdge(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={row}
      className="no-scrollbar relative -mt-2 flex gap-x-[30px] overflow-x-auto px-[22px] pb-1 text-14 max-md:px-[18px] max-md:text-15"
    >
      {children}
    </div>
  );
}

/** Ways to narrow a list, the one for everything first. */
export default function Filters<T extends string>(props: Props<T>) {
  return (
    <FilterRow>
      <OneOf {...props} className={FILTER_GAP} />
    </FilterRow>
  );
}
