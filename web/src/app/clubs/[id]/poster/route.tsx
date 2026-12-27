import { ClubPoster } from "@components/preview/LinkPosters";
import { formatDay, formatStart } from "../../../utils/calendarUtils";
import { initialOf, logoSources } from "../../../utils/logo";
import { colorOfHost } from "../../../utils/orgColors";
import { fetchPublic } from "../../../utils/shared";
import type { OrgSummary, Series } from "../../../utils/types";
import { thereOf } from "../../../utils/there";
import { noPicture, pictureFrom, pictureOf, PRIVATE, shared, soon } from "~/server/linkPicture";

/** In milliseconds. */
const PATIENCE = 900;

function whenOf({ start_datetime, event_timezone, is_all_day }: Series) {
  const start = thereOf(start_datetime, event_timezone);
  return is_all_day ? formatDay(start) : `${formatDay(start)}, ${formatStart(start)}`;
}

type Context = { params: Promise<{ id: string }> };

/** What a chat shows of the link of a club. */
export async function GET(_: Request, { params }: Context) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return noPicture();
  const org = await fetchPublic<OrgSummary>(`/organizations/${id}/summary`);
  if (!org || org.type === "COURSE") return noPicture();
  // Its file, without the way over TartanConnect.
  const [file] = org.logo ? logoSources(org.logo, true) : [];
  const logo = file && (await soon(pictureFrom(file), PATIENCE));
  const [next] = org.upcoming;
  return pictureOf(
    <ClubPoster
      name={org.name}
      color={colorOfHost(org.org_id)}
      logo={logo}
      letter={initialOf(org.name)}
      next={next && [next.title, whenOf(next)]}
    />,
    // Without its logo, it is not for long.
    { cache: file && !logo ? PRIVATE : shared(600) },
  );
}
