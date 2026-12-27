"use client";

import type { ComponentProps, MouseEvent } from "react";
import { useOpen } from "../hooks/useOpen";
import { type Open, pathOf, toParam } from "../utils/open";

type Props = Omit<ComponentProps<"a">, "href"> & { to: Open };

/** Not one that asks for a new tab or window. */
export const isPlainClick = (e: MouseEvent) =>
  e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** A link to a course, club or event. A click opens it beside what the person is doing, a new tab gets its page. */
export default function OpenLink({ to, onClick, ...props }: Props) {
  const { show } = useOpen();
  return (
    <a
      href={pathOf(to) ?? `/?open=${toParam(to)}`}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || !isPlainClick(e)) return;
        e.preventDefault();
        show(to);
      }}
      {...props}
    />
  );
}
