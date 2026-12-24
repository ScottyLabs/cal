import type { ReactNode } from "react";
import { useRemembered } from "../../hooks/useRemembered";
import NearEnd from "./NearEnd";

const STEP = 60;

/** Three columns at most, and one on a phone. */
export const COLUMNS =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(210px,30%)),1fr))] gap-x-[26px]";

type Props<T> = {
  /** What is shown. Each remembers how far it has been read. */
  view: string;
  items: T[];
  children: (item: T) => ReactNode;
};

/** Rows in columns, with more added as the person gets near the end. */
export default function LongList<T>({ view, items, children }: Props<T>) {
  const [counts, setCounts] = useRemembered<Record<string, number>>("rows", {});
  const count = counts[view] ?? STEP;
  return (
    <>
      <ul className={COLUMNS}>{items.slice(0, count).map(children)}</ul>
      {count < items.length && (
        <NearEnd
          key={`${view}/${count}`}
          onNear={() => setCounts({ ...counts, [view]: count + STEP })}
        />
      )}
    </>
  );
}
