import type { ReactNode } from "react";
import { formatLongDay } from "../../utils/calendarUtils";
import { fromKey } from "../../utils/days";
import { openHost } from "../../utils/open";
import { endOf, hasHours, onSameDay, startOf } from "../../utils/session";
import type { CanceledPage, OrgSummary } from "../../utils/types";
import OpenLink from "../OpenLink";
import { buttonClass } from "../ui/Button";
import Fact from "../ui/Fact";
import { quietLink } from "../ui/links";
import { AlsoFrom } from "./Dates";
import Poster from "./Poster";
import PosterMark from "./PosterMark";
import { titleSize } from "./titleSize";

type Props = {
  canceled: CanceledPage;
  /** What else its host has. */
  host?: OrgSummary;
  size: "panel" | "page";
  /** The way back to all events, on its page. */
  back: ReactNode;
};

function Host({ canceled: { org, host } }: { canceled: CanceledPage }) {
  if (!org) return <p className="mt-1.5 text-muted">{host}</p>;
  return (
    <OpenLink to={openHost(org)} className={`${quietLink} mt-1.5`}>
      <span className="min-w-0 break-words">{host}</span>
    </OpenLink>
  );
}

/** A date that does not happen, in the order of one that does: the poster that people know it by, faded, and that it was canceled in place of when it is. */
export default function CanceledView({ canceled, host, size, back }: Props) {
  const { canceled: title, org, day, message, next, poster: number, picture } = canceled;
  const times = onSameDay(canceled);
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
    />
  );
  const details = (
    <>
      <div
        className={`grid gap-[11px] ${size === "page" ? "mt-[22px] text-15 leading-[21px]" : "mt-5"}`}
      >
        <Fact icon="clock">
          <p className="font-semibold text-now">
            This event was canceled. It was scheduled for {formatLongDay(fromKey(day))}.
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
    <article className="h-full md:grid md:grid-cols-[minmax(0,46%)_minmax(0,1fr)]">
      <div className="flex h-14 items-center px-[18px] empty:hidden md:hidden">{back}</div>
      {poster}
      <div className="relative no-scrollbar px-11 pb-[50px] max-md:px-[18px] max-md:pb-10 md:overflow-y-auto">
        <div className="mb-[30px] flex h-[60px] items-center max-md:mb-0 max-md:h-5">
          <div className="max-md:hidden">{back}</div>
        </div>
        <div className="max-w-[460px]">
          <h1 className="text-40 font-bold leading-[42px] tracking-tighter narrow [text-wrap:balance] max-xl:text-28 max-xl:leading-8">
            <s>{title}</s>
          </h1>
          <Host canceled={canceled} />
          {details}
        </div>
      </div>
    </article>
  );
}
