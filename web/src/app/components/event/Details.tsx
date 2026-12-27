import { hasPage, plainText } from "../../utils/event";
import type { EventPage } from "../../utils/types";
import PlaceMap from "../place/PlaceMap";
import { quietLink } from "../ui/links";
import Part from "../ui/Part";
import About from "./About";
import Actions from "./Actions";
import { AlsoFrom, MoreDates, OtherTimes } from "./Dates";
import Facts from "./Facts";
import GuestList from "./GuestList";
import type { EventData } from "./useEvent";

type Props = { event: EventData; size: "panel" | "page" };

/** Where it comes from, when nobody added it here. */
function Source({ page }: { page: EventPage }) {
  if (!hasPage(page) && !page.is_linked) return null;
  return (
    <p className="mt-[26px] flex flex-wrap gap-x-4 gap-y-2 max-md:gap-y-4">
      {hasPage(page) && (
        <a href={page.source_url!} target="_blank" rel="noopener noreferrer" className={quietLink}>
          {page.source_url!.includes("tartanconnect") ? "View on TartanConnect" : "View original"}
        </a>
      )}
      {page.is_linked && <span className="text-faint">From a linked calendar</span>}
    </p>
  );
}

/** What a club says of itself, in its first two sentences. */
const inShort = (text: string) =>
  plainText(text)
    .split(/(?<=[.!?])\s+/)
    .slice(0, 2)
    .join(" ");

/** All that is known of an event, but its title and host, in one order for everyone. Who holds it also has its guests, right after what they do with it. */
export default function Details({ event, size }: Props) {
  const { session, sessions, page, host, isHosting, isOwn } = event;
  const isPage = size === "page";
  const isHelp = session.kind === "help";
  const kind = [page?.audience, page?.topics?.join(", ")].filter(Boolean).join("\n");
  const about = [plainText(page?.description ?? ""), kind].filter(Boolean).join("\n\n");

  return (
    <>
      <div
        className={
          isPage
            ? "mt-[22px] grid gap-[15px] text-15 leading-[21px] [&_svg]:mt-[3px]"
            : "mt-5 grid gap-[11px]"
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
      <Actions event={event} size={size} />
      {isHosting && page?.guest_list && <GuestList event={event} page={page} />}
      <PlaceMap session={session} sessions={sessions} isPage={isPage} />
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
      {page && !isHelp && <MoreDates page={page} />}
      {host && <AlsoFrom session={session} host={host} />}
      {page && <Source page={page} />}
    </>
  );
}
