"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "~/context/AuthContext";
import Icon from "./ui/Icon";
import { managePath } from "../utils/open";
import type { HostKind, HostStanding } from "../utils/types";
import ClaimDialog from "./ClaimDialog";

const WORDS: Record<HostKind, { people: string; ask: string; manage: string }> = {
  club: { people: "the club", ask: "Is this your club?", manage: "Manage club" },
  course: { people: "course staff", ask: "Are you course staff?", manage: "Manage course" },
  group: { people: "the group", ask: "Is this your group?", manage: "Manage page" },
};

const ACTION =
  "rounded text-ink underline decoration-line-strong underline-offset-2 hover:decoration-current disabled:text-muted disabled:no-underline max-md:py-3";

type Props = {
  host: HostStanding & { org_id: number; name: string };
  kind: HostKind;
  /** On its page, which has the way to manage it at the top. */
  isPage?: boolean;
};

/** Who keeps the page of a host right: its own people, or the source it was read from. */
export default function HostStatus({ host, kind, isPage = false }: Props) {
  const { isSignedIn, dbUser } = useAuth();
  const [isAsking, setIsAsking] = useState(false);
  const [askedFor, setAskedFor] = useState<number>();
  const isWaiting = host.claimed || askedFor === host.org_id;
  const { people, ask, manage } = WORDS[kind];

  // Site admins look after the pages that nobody runs yet, too.
  const canManage = host.yours || dbUser?.is_site_admin === true;
  const link = canManage && !isPage && (
    <Link href={managePath({ id: host.org_id, name: host.name })} className={ACTION}>
      {manage}
    </Link>
  );

  if (host.yours) return link && <Line>{link}</Line>;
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
      {host.declined && !isWaiting && !canManage && <span>Your request was declined</span>}
      {isSignedIn && !canManage && (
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
