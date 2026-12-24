"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiChevronLeft } from "react-icons/fi";
import GlobalSearch from "../search/GlobalSearch";
import { PLACES, placeOf } from "./places";

const TITLE = "title min-w-0 truncate text-[22px] leading-[26px]";

/** The top of every page on a phone. The page of one course, club or event has the way back to all of them. */
export default function PhoneHeader({ account }: { account: ReactNode }) {
  const pathname = usePathname();
  const place = PLACES.find(({ href }) => href === placeOf(pathname));

  return (
    <header className="flex h-12 flex-shrink-0 items-center pl-[18px] pr-1.5">
      {place && place.href !== pathname ? (
        <Link href={place.href} className="-ml-1.5 flex h-11 min-w-0 items-center gap-0.5">
          <FiChevronLeft aria-hidden size={20} className="flex-shrink-0" />
          <span className={TITLE}>{place.label}</span>
        </Link>
      ) : (
        <p className={TITLE}>
          {place?.label ?? (pathname.startsWith("/manager") ? "Manage" : "CMU Cal")}
        </p>
      )}
      <div className="ml-auto flex min-w-0 items-center">
        <GlobalSearch />
        {account}
      </div>
    </header>
  );
}
