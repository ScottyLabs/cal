import type { ReactNode } from "react";
import { formatLongDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { openHost } from "../../utils/open";
import { endOf, hasHours, onSameDay, startOf } from "../../utils/session";
import type { CanceledPage, OrgSummary } from "../../utils/types";
import { shortName } from "../../utils/api/organizations";
import { ClubLogo } from "../host/HostMark";
import OpenLink from "../OpenLink";
import { buttonClass } from "../ui/Button";
import Fact from "../ui/Fact";
import { quietLink } from "../ui/links";
import { AlsoFrom } from "./Dates";
import Poster from "./Poster";
import PosterMark from "./PosterMark";
import PosterPage, { PageTitle } from "./PosterPage";
import { timesOf } from "./times";
import { titleSize } from "./titleSize";

type Props = {
  canceled: CanceledPage;
  /** What else its host has. */
  host?: OrgSummary;
  size: "panel" | "page";
  /** The way back to all events, on its page. */
  back: ReactNode;
};

function Host({ canceled, isPage }: { canceled: CanceledPage; isPage?: boolean }) {
  const { org, host } = canceled;
  const style = isPage ? "mb-2.5 text-15 leading-[18px]" : "mt-1.5";
  if (!org) return <p className={`text-muted ${style}`}>{host}</p>;
  return (
    <OpenLink to={openHost(org)} className={`${quietLink} gap-[9px] ${style}`}>
      {isPage && shortName(host) === host && (
        <ClubLogo id={org.id} name={host} logo={org.logo} size={26} />
      )}
      <span className="min-w-0 break-words">{host}</span>
    </OpenLink>
  );
}

/** A date that does not happen, in the order of one that does: the poster that people know it by, faded, and that it was canceled in place of when it is. */
export default function CanceledView({ canceled, host, size, back }: Props) {
  const { canceled: title, org, day, message, next, poster: number, picture } = canceled;
  const times = onSameDay(canceled);
  const [longDay, hours] = timesOf(times);
  // The large day is crossed out there, unless the title is in its place.
  const isDaySaid = size === "page" && !picture;
  const poster = (
    <Poster
      event={{
        title,
        start: startOf(times),
        end: endOf(times),
        allDay: !hasHours(times),
        poster: number,
        picture,
      }}
      mark={org && <PosterMark {...org} />}
      tall={size === "page"}
      isCanceled
      // The way back lies there, and does not fade with it.
      above={back && <span className="block h-12 wide:hidden" />}
    />
  );
  const details = (
    <>
      <div
        className={`grid gap-[11px] ${size === "page" ? "mt-[22px] text-15 leading-[21px]" : "mt-5"}`}
      >
        <Fact icon="clock">
          <p className="font-semibold text-now">
            This event was canceled.
            {!isDaySaid && ` It was scheduled for ${formatLongDay(fromKey(day))}.`}
          </p>
          {message && <p className="mt-1 whitespace-pre-line text-ink">"{message}"</p>}
        </Fact>
      </div>
      {next && (
        <OpenLink
          to={{ kind: "event", id: next.event_id, day: next.day, key: next.key }}
          className={`${buttonClass({ variant: "outline", size: "lg" })} mt-[18px] w-full`}
        >
          Next date: {formatLongDay(fromKey(next.day))}
        </OpenLink>
      )}
      {host && <AlsoFrom title={title} host={host} />}
    </>
  );

  if (size === "panel") {
    return (
      <>
        <div className="grid grid-cols-[150px_minmax(0,1fr)] items-end gap-4 pt-[3px]">
          {poster}
          <div className="pt-8">
            <h2 className={`title break-words ${titleSize(title)}`}>
              <s>{title}</s>
            </h2>
            <Host canceled={canceled} />
          </div>
        </div>
        {details}
      </>
    );
  }
  return (
    <>
      <div className="absolute left-[18px] top-1.5 z-[1] md:left-11 wide:hidden">{back}</div>
      <PosterPage poster={poster} back={back}>
        <Host canceled={canceled} isPage />
        <PageTitle>
          {isDaySaid ? (
            <>
              <span className="sr-only">{title}, </span>
              <s>
                {longDay}
                <br />
                {hours}
              </s>
            </>
          ) : (
            <s>{title}</s>
          )}
        </PageTitle>
        {details}
      </PosterPage>
    </>
  );
}
