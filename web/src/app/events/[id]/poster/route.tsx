import type { NextRequest } from "next/server";
import PosterImage, { UPRIGHT, UprightPoster } from "@components/event/PosterImage";
import { pictureUrl } from "../../../utils/poster";
import { canceledThere, posterThere } from "@components/event/posterThere";
import { loadEvent } from "~/server/event";
import { noPicture, pictureFrom, pictureOf, PRIVATE, shared, soon } from "~/server/linkPicture";

/** In milliseconds. Without it, the link still has a poster of ours. */
const PATIENCE = 1000;

type Context = { params: Promise<{ id: string }> };

/** The poster of an event in the shape that chats show with a link, or upright with `shape=tall`. */
export async function GET(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const day = request.nextUrl.searchParams.get("day") ?? undefined;
  const event = await loadEvent(id, day);
  // The address of one that is not listed has its key.
  const cache = event && "is_listed" in event && event.is_listed ? shared(60) : PRIVATE;
  if (!event || "class_of" in event) return noPicture();

  const picture = event.picture
    ? await soon(pictureFrom(pictureUrl(event.picture)), PATIENCE)
    : undefined;
  if ("canceled" in event) {
    return pictureOf(
      <PosterImage event={canceledThere(event)} host={event.host} picture={picture} isCanceled />,
      { cache },
    );
  }
  if (request.nextUrl.searchParams.get("shape") === "tall") {
    const poster = <UprightPoster event={posterThere(event)} picture={picture} />;
    return pictureOf(poster, { ...UPRIGHT, cache });
  }
  const host = [event.host, ...(event.cohost ? [event.cohost] : [])]
    .map(({ course_number, name }) => course_number ?? name)
    .join(" and ");
  return pictureOf(<PosterImage event={posterThere(event)} host={host} picture={picture} />, {
    cache,
  });
}
