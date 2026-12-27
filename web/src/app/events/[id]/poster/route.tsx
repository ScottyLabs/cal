import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import PosterImage, { UPRIGHT, UprightPoster } from "@components/event/PosterImage";
import { pictureUrl } from "../../../utils/poster";
import { posterThere } from "@components/event/posterThere";
import { loadEvent } from "~/server/event";

/** Without it, the link still has a poster of ours. */
async function load(picture: string) {
  try {
    const response = await fetch(pictureUrl(picture), { signal: AbortSignal.timeout(3000) });
    if (!response.ok) return undefined;
    const bytes = Buffer.from(await response.arrayBuffer());
    return `data:image/jpeg;base64,${bytes.toString("base64")}`;
  } catch (error) {
    console.error("Failed to load the poster of a link", picture, error);
    return undefined;
  }
}

type Context = { params: Promise<{ id: string }> };

/** The poster of an event in the shape that chats show with a link, or upright with `shape=tall`. */
export async function GET(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const day = request.nextUrl.searchParams.get("day") ?? undefined;
  const event = /^\d+$/.test(id) && (await loadEvent(id, day));
  if (!event || "class_of" in event) return new Response("Not found", { status: 404 });

  const font = await readFile(join(process.cwd(), "src/app/fonts/Archivo-Poster.ttf"));
  const isUpright = request.nextUrl.searchParams.get("shape") === "tall";
  const picture = event.picture ? await load(event.picture) : undefined;
  const host = [event.host, ...(event.cohost ? [event.cohost] : [])]
    .map(({ course_number, name }) => course_number ?? name)
    .join(" and ");
  return new ImageResponse(
    isUpright ? (
      <UprightPoster event={posterThere(event)} picture={picture} />
    ) : (
      <PosterImage event={posterThere(event)} host={host} picture={picture} />
    ),
    {
      ...(isUpright ? UPRIGHT : { width: 1200, height: 630 }),
      fonts: [{ name: "Archivo", data: font, weight: 800 }],
      headers: { "Cache-Control": "public, max-age=3600" },
    },
  );
}
