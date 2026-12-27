import { Fragment } from "react";
import { openHost } from "../../utils/open";
import { ClubLogo } from "../host/HostMark";
import { shortName } from "../../utils/api/organizations";
import OpenLink from "../OpenLink";
import type { EventData } from "./useEvent";

export const LINK =
  "tap inline-flex items-center font-medium text-muted underline-offset-[3px] hover:text-ink hover:underline";

type Props = { event: EventData; size: "panel" | "page" };

/** Who holds it: one host, or two together. */
export default function Host({ event: { session, isHosting }, size }: Props) {
  const isPage = size === "page";
  const { host_id, host, logo, cohost } = session;
  const isYou = isHosting && !cohost;
  if (isYou && !isPage) return null;

  const style = isPage ? "gap-[9px] text-15 leading-[18px]" : "";
  const hosts = [{ id: host_id, name: host, logo }, ...(cohost ? [cohost] : [])];
  return (
    <div className={`flex flex-wrap items-center gap-x-1.5 ${isPage ? "mb-2.5" : "mt-1.5"}`}>
      {hosts.map(({ id, name, logo: mark }, index) => (
        <Fragment key={id}>
          {index > 0 && <span className="text-muted">and</span>}
          <OpenLink to={openHost({ id, name })} className={`${LINK} ${style}`}>
            {isPage && shortName(name) === name && (
              <ClubLogo id={isYou ? 0 : id} name={isYou ? "You" : name} logo={mark} size={26} />
            )}
            <span className="min-w-0 break-words">{isYou ? "Hosted by you" : name}</span>
          </OpenLink>
        </Fragment>
      ))}
    </div>
  );
}
