"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import Icon from "./ui/Icon";
import { quietLink } from "./ui/links";
import { managePath, openHost, pathOf } from "../utils/open";
import type { Session } from "../utils/session";
import type { HostKind, HostStanding } from "../utils/types";
import ClaimDialog from "./ClaimDialog";
import FeedbackModal, { pageOfDate } from "./FeedbackModal";

/** In the address of someone who asked to manage it, and had to sign in first. */
const ASKS = "manage";

const WORDS: Record<HostKind, { what: string; people: string; ask: string; manage: string }> = {
  club: { what: "club", people: "the club", ask: "Is this your club?", manage: "Manage club" },
  course: {
    what: "course",
    people: "course staff",
    ask: "Are you course staff?",
    manage: "Manage course",
  },
  group: { what: "group", people: "the group", ask: "Is this your group?", manage: "Manage page" },
};

type Props = {
  host: HostStanding & { org_id: number; name: string };
  kind: HostKind;
  /** On its page, which has the way to manage it at the top. */
  isPage?: boolean;
  /** The class that is open in a course, which a report is about then. */
  meeting?: Session;
};

/** Who keeps the page of a host right: its own people, or the source it was read from. */
export default function HostStatus({ host, kind, isPage = false, meeting }: Props) {
  const { isSignedIn, dbUser, signIn } = useAuth();
  // Whoever signed in to ask goes on with it.
  const wants = useSearchParams().has(ASKS);
  const [isAsking, setIsAsking] = useState(isPage && isSignedIn && wants);
  useEffect(() => {
    if (wants && isSignedIn) window.history.replaceState(null, "", window.location.pathname);
  }, [wants, isSignedIn]);
  const [askedFor, setAskedFor] = useState<number>();
  const isWaiting = host.claimed || askedFor === host.org_id;
  const { what, people, ask, manage } = WORDS[kind];
  const [isReporting, setIsReporting] = useState(false);

  // Site admins look after the pages that nobody runs yet, too.
  const canManage = host.yours || dbUser?.is_site_admin === true;
  const link = canManage && !isPage && (
    <Link href={managePath({ id: host.org_id, name: host.name })} className={quietLink}>
      {manage}
    </Link>
  );

  const report = isSignedIn && !canManage && (
    <>
      <button type="button" className={quietLink} onClick={() => setIsReporting(true)}>
        Report a problem
      </button>
      {isReporting && (
        <FeedbackModal
          about={
            meeting
              ? { what: "class", page: pageOfDate(meeting) }
              : { what, page: pathOf(openHost({ id: host.org_id, name: host.name }))! }
          }
          onClose={() => setIsReporting(false)}
        />
      )}
    </>
  );

  const request = !canManage && (isSignedIn || kind !== "group") && (
    <>
      {host.declined && !isWaiting && <span>Your request was declined</span>}
      <button
        type="button"
        className={quietLink}
        aria-disabled={isWaiting}
        onClick={() => {
          if (isSignedIn) setIsAsking(!isWaiting);
          else signIn(`${window.location.pathname}?${ASKS}`);
        }}
      >
        {isWaiting
          ? "Request pending"
          : host.declined
            ? "Send another request"
            : host.managed && kind !== "course"
              ? "Are you an officer?"
              : ask}
      </button>
      {isAsking && (
        <ClaimDialog
          host={{ ...host, kind }}
          onSent={() => setAskedFor(host.org_id)}
          onClose={() => setIsAsking(false)}
        />
      )}
    </>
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
        {request}
        {report}
      </Line>
    );
  }
  if (!host.source && !isSignedIn && kind === "group") return null;
  return (
    <Line>
      {host.source && <span>Source: {host.source}</span>}
      {link}
      {request}
      {report}
    </Line>
  );
}

function Line({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-3 text-muted">{children}</div>;
}
