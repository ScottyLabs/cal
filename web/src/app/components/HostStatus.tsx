"use client";

import { useState } from "react";
import Link from "next/link";
import { FiCheck } from "react-icons/fi";
import { useAuth } from "~/context/AuthContext";
import type { HostKind, HostStanding } from "../utils/types";
import ClaimDialog from "./ClaimDialog";

const WORDS: Record<HostKind, { people: string; ask: string }> = {
  club: { people: "the club", ask: "Is this your club?" },
  course: { people: "the course staff", ask: "On the course staff?" },
  group: { people: "the group", ask: "Is this your group?" },
};

const ACTION =
  "rounded text-accent-text underline-offset-2 enabled:hover:underline disabled:text-muted max-md:py-3";

type Props = { host: HostStanding & { org_id: number; name: string }; kind: HostKind };

/** Who keeps the page of a host right: its own people, or the source it was read from. */
export default function HostStatus({ host, kind }: Props) {
  const { isSignedIn } = useAuth();
  const [isAsking, setIsAsking] = useState(false);
  const [askedFor, setAskedFor] = useState<number>();
  const isWaiting = host.claimed || askedFor === host.org_id;
  const { people, ask } = WORDS[kind];

  if (host.yours) {
    return (
      <Line>
        You run this
        <Link
          href={`/manager?org=${host.org_id}`}
          className="rounded text-accent-text underline-offset-2 hover:underline max-md:py-3"
        >
          Manage
        </Link>
      </Line>
    );
  }
  if (host.managed) {
    return (
      <Line>
        <span>
          <FiCheck aria-hidden size={14} className="mr-1 inline align-[-2px]" />
          Run by {people} on CMU Cal
        </span>
      </Line>
    );
  }
  if (!host.source && !isSignedIn) return null;
  return (
    <Line>
      {host.source && <span>From {host.source}</span>}
      {isSignedIn && (
        <button
          type="button"
          className={ACTION}
          disabled={isWaiting}
          onClick={() => setIsAsking(true)}
        >
          {isWaiting ? "Waiting for approval" : ask}
        </button>
      )}
      {isAsking && (
        <ClaimDialog
          host={{ ...host, kind }}
          onSent={() => setAskedFor(host.org_id)}
          onClose={() => setIsAsking(false)}
        />
      )}
    </Line>
  );
}

function Line({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-[13px] text-muted">{children}</div>
  );
}
