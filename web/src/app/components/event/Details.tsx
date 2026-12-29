import { useSchedule } from "~/context/ScheduleContext";
import { hasPage, plainText, siteOf } from "../../utils/event";
import type { EventPage } from "../../utils/types";
import { whereOf } from "../../utils/places";
import PlaceMap, { isOnMap } from "../place/PlaceMap";
import { quietLink } from "../ui/links";
import Part from "../ui/Part";
import { Skeleton } from "../ui/States";
import About from "./About";
import Actions from "./Actions";
import { AlsoFrom, MoreDates, OtherTimes } from "./Dates";
import Facts from "./Facts";
import GuestList from "./GuestList";
import type { EventData } from "./useEvent";

type Props = { event: EventData; size: "panel" | "page" };

/** Where it comes from, when nobody added it here. */
function Source({ page }: { page: EventPage }) {
  if (!hasPage(page) && !page.is_linked && !page.also_at) return null;
  return (
    <p className="mt-[26px] flex flex-wrap gap-x-4 gap-y-2 max-md:gap-y-4">
      {hasPage(page) && (
        <a href={page.source_url!} target="_blank" rel="noopener noreferrer" className={quietLink}>
          {page.source_url!.includes("tartanconnect") ? "View on TartanConnect" : "View original"}
        </a>
      )}
      {page.is_linked && <span className="text-faint">From a linked calendar</span>}
      {page.also_at && (
        <a href={page.also_at} target="_blank" rel="noopener noreferrer" className={quietLink}>
          Also on {siteOf(page.also_at)}
        </a>
      )}
    </p>
  );
}

/** What a club says of itself, in its first two sentences. */
const inShort = (text: string) =>
  plainText(text)
    .split(/(?<=[.!?])\s+/)
    .slice(0, 2)
    .join(" ");

/** All that is known of an event, but its title and host, in one order for everyone. Who holds it also has its guests, right after what they do with it. Each part waits for those above it, so that nothing moves once it is there. */
export default function Details({ event, size }: Props) {
  const { session, sessions, page, host, isHosting } = event;
  // With it is known whether there is something to say about how it fits.
  const { loading: isStarting } = useSchedule();
  const isPage = size === "page";
  const isHelp = session.kind === "help";
  const kind = [page?.audience, page?.topics?.join(", ")].filter(Boolean).join("\n");
  const about = [plainText(page?.description ?? ""), kind].filter(Boolean).join("\n\n");
  // Under the map is the walk from what the person goes to before it.
  const isMapDone = !event.isWeekLoading || !isOnMap(whereOf(session));

  const more = isMapDone && (
    <>
      {about && (
        <Part title="About">
          <About text={about} isPage={isPage} />
        </Part>
      )}
      {!event.isHostLoading && (
        <>
          {isPage && !isHosting && host?.description && (
            <Part title={host.name}>
              <About text={inShort(host.description)} isPage />
            </Part>
          )}
          {isHelp && sessions && <OtherTimes session={session} sessions={sessions} />}
          {page && !isHelp && <MoreDates page={page} />}
          {host ? (
            <AlsoFrom title={session.title} host={host}>
              {page && <Source page={page} />}
            </AlsoFrom>
          ) : (
            page && <Source page={page} />
          )}
        </>
      )}
    </>
  );
  const rest = (
    <>
      <PlaceMap session={session} sessions={sessions} isPage={isPage} />
      {more}
    </>
  );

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
          isWeekLoading={event.isWeekLoading}
          page={page}
          isHosting={isHosting}
          isPage={isPage}
        />
      </div>
      {event.loading || isStarting ? (
        <Skeleton className="arrives mt-[18px] h-[42px] max-md:h-12" />
      ) : (
        <>
          <Actions event={event} size={size} />
          {isHosting && page?.guest_list ? (
            <GuestList event={event} page={page}>
              {rest}
            </GuestList>
          ) : (
            rest
          )}
        </>
      )}
    </>
  );
}
