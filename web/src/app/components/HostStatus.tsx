"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "~/context/AuthContext";
import Icon from "./ui/Icon";
import type { HostKind, HostStanding } from "../utils/types";
import ClaimDialog from "./ClaimDialog";

const WORDS: Record<HostKind, { people: string; ask: string; manage: string }> = {
  club: { people: "the club", ask: "Is this your club?", manage: "Manage club" },
  course: { people: "course staff", ask: "Are you course staff?", manage: "Manage course" },
  group: { people: "the group", ask: "Is this your group?", manage: "Manage page" },
};

const ACTION =
  "rounded text-ink underline decoration-line-strong underline-offset-2 hover:decoration-current disabled:text-muted disabled:no-underline max-md:py-3";

type Props = { host: HostStanding & { org_id: number; name: string }; kind: HostKind };

/** Who keeps the page of a host right: its own people, or the source it was read from. */
export default function HostStatus({ host, kind }: Props) {
  const { isSignedIn, dbUser } = useAuth();
  const [isAsking, setIsAsking] = useState(false);
  const [askedFor, setAskedFor] = useState<number>();
  const isWaiting = host.claimed || askedFor === host.org_id;
  const { people, ask, manage } = WORDS[kind];

  // Site admins look after the pages that nobody runs yet, too.
  const link = (host.yours || dbUser?.is_site_admin) && (
    <Link href={`/manager?org=${host.org_id}`} className={ACTION}>
      {manage}
    </Link>
  );

  if (host.yours) return <Line>{link}</Line>;
  if (host.managed) {
    return (
      <Line>
        <span>
          <Icon name="check" className="mr-1 inline align-[-2px]" />
          Managed by {people}
        </span>
        {link}
      </Line>
    );
  }
  if (!host.source && !isSignedIn) return null;
  return (
    <Line>
      {host.source && <span>Source: {host.source}</span>}
      {link}
      {host.declined && !isWaiting && !link && <span>Your request was declined</span>}
      {isSignedIn && !link && (
        <button
          type="button"
          className={ACTION}
          disabled={isWaiting}
          onClick={() => setIsAsking(true)}
        >
          {isWaiting ? "Request pending" : host.declined ? "Send another request" : ask}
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
  return <div className="flex flex-wrap items-center gap-x-3 text-muted">{children}</div>;
}
