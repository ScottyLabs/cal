"use client";

import Link from "next/link";
import { useAuth } from "~/context/AuthContext";
import { useOpen } from "../../hooks/useOpen";
import Icon from "../ui/Icon";

const LINK =
  "inline-flex h-8 items-center gap-1.5 rounded-control px-[11px] font-medium transition-colors hover:bg-fill max-md:h-10";

type Props = {
  list: "Courses" | "Clubs";
  /** The address of the calendar with this open beside it. */
  calendar?: string;
  /** Its id, for someone who can manage it. */
  manages?: number;
};

/** The way back to all of them, and to what its people can change. People who are not signed in have a header with the first. */
export default function PageBar({ list, calendar, manages }: Props) {
  const { isSignedIn } = useAuth();
  const { open, show, close } = useOpen();
  if (!isSignedIn) return <div className="h-5 max-md:h-3" />;
  const isManaging = open?.kind === "manage";
  return (
    <div className="-mx-3 flex h-[60px] items-center max-md:h-14">
      <Link href={`/${list.toLowerCase()}`} className={`${LINK} mr-auto`}>
        <Icon name="left" />
        {list}
      </Link>
      {calendar && (
        // On a phone it would cover the calendar.
        <Link href={calendar} className={`${LINK} max-md:hidden`}>
          Show on calendar
        </Link>
      )}
      {manages !== undefined && (
        <button
          type="button"
          className={`${LINK} font-semibold`}
          onClick={() => (isManaging ? close() : show({ kind: "manage", id: manages }))}
        >
          {isManaging ? "Done" : "Manage"}
        </button>
      )}
    </div>
  );
}
