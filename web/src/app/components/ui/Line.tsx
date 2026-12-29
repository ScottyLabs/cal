import type { ReactNode } from "react";

type Props = {
  children?: ReactNode;
  /** What is never cut: "until 5 PM", "34 going". */
  end?: string;
};

/** One line under a title in a list, with two facts at most. Where there is no room for both, the first one is cut. */
export default function Line({ children, end }: Props) {
  if (!children && !end) return null;
  return (
    <span className="flex">
      {children && <span className="min-w-0 truncate">{children}</span>}
      {end && (
        <span className="flex-shrink-0 whitespace-pre">
          {children ? `, ${end}` : end.charAt(0).toUpperCase() + end.slice(1)}
        </span>
      )}
    </span>
  );
}
