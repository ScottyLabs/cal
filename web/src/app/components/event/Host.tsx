import { openHost } from "../../utils/open";
import { ClubLogo } from "../host/HostMark";
import { shortName } from "../../utils/api/organizations";
import OpenLink from "../OpenLink";
import type { EventData } from "./useEvent";

export const LINK =
  "tap inline-flex items-center font-medium text-muted underline-offset-[3px] hover:text-ink hover:underline";

type Props = { event: EventData; size: "panel" | "page" };

/** Who holds it. */
export default function Host({ event: { session, isHosting }, size }: Props) {
  const isPage = size === "page";
  const style = isPage ? "mb-2.5 gap-[9px] text-15 leading-[18px]" : "mt-1.5";
  if (isHosting && !isPage) return null;

  const isClub = shortName(session.host) === session.host;
  const name = isHosting ? "Hosted by you" : session.host;
  const content = (
    <>
      {isPage && isClub && (
        <ClubLogo
          id={isHosting ? 0 : session.host_id}
          name={isHosting ? "You" : session.host}
          logo={session.logo}
          size={26}
        />
      )}
      <span className="min-w-0 break-words">{name}</span>
    </>
  );
  return (
    <OpenLink to={openHost(session)} className={`${LINK} ${style}`}>
      {content}
    </OpenLink>
  );
}
