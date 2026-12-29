"use client";

import Link from "next/link";
import { useAuth } from "~/context/AuthContext";
import { useOpen } from "../../hooks/useOpen";
import { buttonClass } from "../ui/Button";
import { useShareLink } from "../event/useShare";
import Icon from "../ui/Icon";

const LINK = buttonClass({ variant: "quiet", size: "sm" });

type Props = {
  list: "Courses" | "Clubs";
  /** The address of the calendar with this open beside it. */
  calendar: string;
  /** Its id, for someone who can manage it. */
  manages?: number;
  /** For its link: what it is called, and its page. */
  name: string;
  path: string;
};

/** The way back to all of them, and to what its people can change. People who are not signed in have a header with the first. */
export default function PageBar({ list, calendar, manages, name, path }: Props) {
  const { isSignedIn } = useAuth();
  const { open, show } = useOpen();
  const { label, share } = useShareLink(name, path);
  if (!isSignedIn) return <div className="h-5 max-md:h-3" />;
  return (
    <div className="-mx-3 flex h-[60px] items-center max-md:h-14">
      <Link href={`/${list.toLowerCase()}`} className={`${LINK} mr-auto`}>
        <Icon name="left" />
        {list}
      </Link>
      <button type="button" className={LINK} onClick={share}>
        {label}
      </button>
      {/* On a phone it would cover the calendar. */}
      <Link href={calendar} className={`${LINK} max-md:hidden`}>
        Show on calendar
      </Link>
      {manages !== undefined && (
        <button
          type="button"
          // The panel has its own way to close it.
          aria-pressed={open?.kind === "manage"}
          className={`${LINK} !font-semibold aria-pressed:bg-fill`}
          onClick={() => show({ kind: "manage", id: manages })}
        >
          Manage
        </button>
      )}
    </div>
  );
}
