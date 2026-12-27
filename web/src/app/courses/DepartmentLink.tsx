"use client";

import type { ComponentProps } from "react";
import { useSearchParams } from "next/navigation";
import { isPlainClick } from "@components/OpenLink";

const PARAM = "department";

/** The first two digits of its courses, from the address. */
export const useDepartment = () => useSearchParams().get(PARAM);

type Props = Omit<ComponentProps<"a">, "href"> & {
  /** All of them when left out. */ code?: string;
};

/** Shows one department, and leaves what is open beside the list. In the address, so that Back undoes it. */
export default function DepartmentLink({ code, ...props }: Props) {
  const params = new URLSearchParams(useSearchParams());
  if (code) params.set(PARAM, code);
  else params.delete(PARAM);
  // Safari has no `size` for it before 17.
  const query = params.toString();
  const href = `/courses${query && `?${query}`}`;
  return (
    <a
      href={href}
      onClick={(e) => {
        if (!isPlainClick(e)) return;
        e.preventDefault();
        // The page is here already, so there is nothing to ask the server.
        window.history.pushState(null, "", href);
      }}
      {...props}
    />
  );
}
