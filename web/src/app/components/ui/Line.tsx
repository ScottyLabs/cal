import type { ReactNode } from "react";

type Props = {
  children?: ReactNode;
  /** What is never cut: "34 going". `isStrong` for what has to be seen now: "3 spots left". */
  end?: { text: string; isStrong?: boolean };
};

/** One line under a title in a list, with two facts at most. Where there is no room for both, the first one is cut. */
export default function Line({ children, end }: Props) {
  if (!children) return null;
  return (
    <span className="flex">
      <span className="min-w-0 truncate">{children}</span>
      {end && (
        <span className="flex-shrink-0 whitespace-pre">
          , <span className={end.isStrong ? "font-semibold" : ""}>{end.text}</span>
        </span>
      )}
    </span>
  );
}
