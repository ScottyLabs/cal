"use client";

import type { ReactNode } from "react";
import { useCalendar } from "~/context/CalendarContext";
import { campusNow } from "../../utils/clock";
import { openOf } from "../../utils/open";
import { whereText } from "../../utils/places";
import { endOf, hostNames, keyOf, nameOf, type Session, titleOf } from "../../utils/session";
import { lastDayOf } from "../../events/Row";
import GoButton from "../GoButton";
import OpenLink from "../OpenLink";

type Props = {
  session: Session;
  /** What tells the rows apart: the time under a day, the day on the page of a host. */
  label?: string;
  title?: string;
  /** Under the title. Its host and place when left out. */
  children?: ReactNode;
  /** What the person goes to at that time. */
  overlap?: Session;
  /** See GoButton. */
  onGo?: () => void;
  /** Off where the calendar would not show it afterwards. */
  canGo?: boolean;
};

/** One date of an event in a list. Pointing at it shows it on the calendar, and opening it opens its card. */
export default function DateRow({
  session,
  label,
  title,
  children,
  overlap,
  onGo,
  canGo = true,
}: Props) {
  const { point, pointed, selected } = useCalendar();
  const name = title ?? titleOf(session);
  const key = keyOf(session);
  const lastDay = lastDayOf(session);
  const isOpen = pointed.includes(key) || (selected && keyOf(selected) === key);

  return (
    <li
      className="flex"
      onMouseEnter={() => point(session)}
      onMouseLeave={() => point()}
      onFocus={() => point(session)}
      onBlur={() => point()}
    >
      {label && (
        <span className="w-[46px] flex-shrink-0 whitespace-pre-line pt-[9px] text-12 leading-[18px] text-faint narrow">
          {label}
        </span>
      )}
      <div
        className={`flex min-w-0 flex-1 items-center gap-[11px] rounded ${isOpen ? "bg-fill" : "hover:bg-fill"}`}
      >
        <OpenLink
          to={openOf(session)}
          data-keys={key}
          className="min-w-0 flex-1 break-words rounded py-2 pl-2.5 text-13 leading-4 text-muted max-md:text-14 max-md:leading-[17px]"
        >
          <span className="block text-14 font-semibold leading-[17px] text-ink max-md:text-15 max-md:leading-[18px]">
            {name}
          </span>
          {children ?? [hostNames(session), whereText(session)].filter(Boolean).join(", ")}
          {lastDay && <span className="block">Until {lastDay}</span>}
          {overlap && <span className="block text-now">Overlaps {nameOf(overlap)}</span>}
        </OpenLink>
        {canGo && endOf(session) > campusNow() && (
          <GoButton session={session} name={name} onGo={onGo} />
        )}
      </div>
    </li>
  );
}
