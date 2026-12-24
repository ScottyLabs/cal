"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { FiCheck, FiChevronRight } from "react-icons/fi";
import { useSchedule } from "~/context/ScheduleContext";
import { useOrgColors } from "../hooks/useOrgColors";
import OrgName from "./OrgName";

type Props = { orgId: number; name: string; href: string; children: ReactNode };

/** A course or club that is followed: its checkbox shows or hides it on the calendar, its name opens its page. */
export default function HostRow({ orgId, name, href, children }: Props) {
  const { hidden, setHidden } = useSchedule();
  const color = useOrgColors().get(orgId);
  const isShown = !hidden.has(orgId);

  return (
    <li className="flex items-start gap-1">
      <button
        type="button"
        role="checkbox"
        aria-checked={isShown}
        aria-label={`Show ${name} on the calendar`}
        className="-ml-2.5 flex h-10 w-9 flex-shrink-0 items-center justify-center rounded-lg max-md:h-11"
        onClick={() => setHidden(orgId, isShown)}
      >
        <span
          className="flex h-4 w-4 items-center justify-center rounded border-2 text-white"
          style={{ borderColor: color, background: isShown ? color : undefined }}
        >
          {isShown && <FiCheck aria-hidden size={12} strokeWidth={3} />}
        </span>
      </button>
      <Link
        href={href}
        className="group flex min-w-0 flex-1 items-start gap-2 rounded-lg py-2 text-[15px] leading-snug max-md:py-2.5"
      >
        <span className="min-w-0 flex-1">
          <span className="block break-words group-hover:underline group-hover:underline-offset-2">
            <OrgName name={name} />
          </span>
          {children && <span className="mt-0.5 block text-[13px] text-muted">{children}</span>}
        </span>
        <FiChevronRight aria-hidden size={16} className="mt-0.5 flex-shrink-0 text-muted" />
      </Link>
    </li>
  );
}
