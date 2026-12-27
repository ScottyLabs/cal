import { useState } from "react";
import { useAuth } from "~/context/AuthContext";
import { useDraft } from "~/context/DraftContext";
import { campusNow } from "../../utils/clock";
import { hasPage, plainText } from "../../utils/event";
import { linkIdOf, openOf } from "../../utils/open";
import { endOf, titleOf } from "../../utils/session";
import PageLink from "../host/PageLink";
import PlaceMap from "../place/PlaceMap";
import Part from "../ui/Part";
import FeedbackModal from "../FeedbackModal";
import Button from "../ui/Button";
import About from "./About";
import Answer, { BESIDE, MAIN } from "./Answer";
import { AlsoFrom, MoreDates, OtherTimes } from "./Dates";
import Facts from "./Facts";
import GuestList from "./GuestList";
import HostRequest from "./HostRequest";
import { quietLink } from "../ui/links";
import type { EventData } from "./useEvent";
import { useShare } from "./useShare";

type Props = { event: EventData; size: "panel" | "page" };

/** Of someone who holds it. */
function HostActions({ event: { session } }: { event: EventData }) {
  const { label, share } = useShare(session);
  const { edit } = useDraft();
  return (
    <div className="mt-[18px] flex gap-2">
      <Button variant="primary" size="lg" className={MAIN} onClick={share}>
        {label}
      </Button>
      <Button
        variant="outline"
        size="lg"
        className={BESIDE}
        onClick={() => void edit(session.event_id, session.day)}
      >
        Edit
      </Button>
    </div>
  );
}

/** Where it comes from, and ways to put it right. */
function Links({ event: { session, page, isHosting }, size }: Props) {
  const { label, share } = useShare(session);
  const { isSignedIn } = useAuth();
  const { edit, copy } = useDraft();
  const [reporting, setReporting] = useState(false);
  if (!page) return null;
  return (
    <div className="mt-[26px] flex flex-wrap gap-x-4 gap-y-2 max-md:gap-y-4">
      {hasPage(page) && (
        <a href={page.source_url!} target="_blank" rel="noopener noreferrer" className={quietLink}>
          {page.source_url!.includes("tartanconnect") ? "View on TartanConnect" : "View original"}
        </a>
      )}
      {page.is_linked && <span className="text-faint">From a linked calendar</span>}
      {size === "panel" && !isHosting && (
        <button type="button" className={quietLink} onClick={share}>
          {label}
        </button>
      )}
      {page.can_edit && page.is_listed && (
        <a
          href={`/events/${linkIdOf({ id: session.event_id, key: session.key })}/print?day=${session.day}`}
          target="_blank"
          rel="noopener noreferrer"
          className={quietLink}
        >
          Print poster
        </a>
      )}
      {page.can_edit && !isHosting && (
        <button
          type="button"
          className={quietLink}
          onClick={() => void edit(session.event_id, session.day)}
        >
          Edit
        </button>
      )}
      {page.can_edit && (
        <button type="button" className={quietLink} onClick={() => void copy(session.event_id)}>
          Duplicate
        </button>
      )}
      {isSignedIn && !isHosting && (
        <button type="button" className={quietLink} onClick={() => setReporting(true)}>
          Report a problem
        </button>
      )}
      {reporting && (
        <FeedbackModal
          title="Report a problem"
          about={`event ${session.event_id}, ${titleOf(session)}, ${session.day}`}
          onClose={() => setReporting(false)}
        />
      )}
    </div>
  );
}

/** What a club says of itself, in its first two sentences. */
const inShort = (text: string) =>
  plainText(text)
    .split(/(?<=[.!?])\s+/)
    .slice(0, 2)
    .join(" ");

/** All that is known of an event, but its title and host. Who holds it has first what they do with it, and not what is there to win guests. */
export default function Details({ event, size }: Props) {
  const { session, sessions, page, host, isHosting, isOwn } = event;
  const isPage = size === "page";
  const isHelp = session.kind === "help";
  const isOver = endOf(session) < campusNow();
  const kind = [page?.audience, page?.topics?.join(", ")].filter(Boolean).join("\n");
  const about = [plainText(page?.description ?? ""), kind].filter(Boolean).join("\n\n");

  return (
    <>
      <div
        className={
          isPage
            ? "mt-[22px] grid gap-[15px] text-15 leading-[21px] [&_svg]:mt-[3px]"
            : "mt-4 grid gap-[11px]"
        }
      >
        <Facts
          session={session}
          sessions={sessions}
          page={page}
          isHosting={isHosting}
          isOwn={isOwn}
          isPage={isPage}
        />
      </div>
      {page?.asked && <HostRequest page={{ ...page, asked: page.asked }} />}
      {isHosting ? <HostActions event={event} /> : !isOver && <Answer event={event} />}
      {!isPage && !isHelp && <PageLink to={openOf(session)}>View event page</PageLink>}
      {!isHosting && <PlaceMap session={session} sessions={sessions} isPage={isPage} />}
      {isHosting && page?.guest_list && <GuestList event={event} page={page} />}
      {page && !isHelp && isHosting && <MoreDates page={page} />}
      {about && (
        <Part title="About">
          <About text={about} isPage={isPage} />
        </Part>
      )}
      {isPage && !isHosting && host?.description && (
        <Part title={host.name}>
          <About text={inShort(host.description)} isPage />
        </Part>
      )}
      {isHelp && sessions && <OtherTimes session={session} sessions={sessions} />}
      {host && !isHosting && <AlsoFrom session={session} host={host} />}
      {page && !isHelp && !isHosting && <MoreDates page={page} />}
      <Links event={event} size={size} />
    </>
  );
}
