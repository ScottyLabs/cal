"use client";

import Link from "next/link";
import { useAuth } from "~/context/AuthContext";
import Icon from "../ui/Icon";

const LINK =
  "inline-flex h-8 items-center gap-1.5 rounded-control px-[11px] font-medium transition-colors hover:bg-fill";

type Props = {
  list: "Courses" | "Clubs";
  /** The address of the calendar with this open beside it. */
  calendar?: string;
};

/** The way back to all of them. People who are not signed in have a header with one. */
export default function PageBar({ list, calendar }: Props) {
  const { isSignedIn } = useAuth();
  if (!isSignedIn) return <div className="h-5 max-md:h-3" />;
  return (
    <div className="-mx-3 flex h-[60px] items-center justify-between max-md:h-14">
      <Link href={`/${list.toLowerCase()}`} className={LINK}>
        <Icon name="left" />
        {list}
      </Link>
      {calendar && (
        // On a phone it would cover the calendar.
        <Link href={calendar} className={`${LINK} max-md:hidden`}>
          Show on calendar
        </Link>
      )}
    </div>
  );
}
