import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import PosterImage from "@components/event/PosterImage";
import { loadEvent, posterOf } from "~/server/event";

type Context = { params: Promise<{ id: string }> };

/** The poster of an event in the shape that chats show with a link. */
export async function GET(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const day = request.nextUrl.searchParams.get("day") ?? undefined;
  const event = /^\d+$/.test(id) && (await loadEvent(id, day));
  if (!event || "class_of" in event) return new Response("Not found", { status: 404 });

  const font = await readFile(join(process.cwd(), "src/app/fonts/Archivo-Poster.ttf"));
  return new ImageResponse(
    <PosterImage event={posterOf(event)} host={event.host.course_number ?? event.host.name} />,
    {
      width: 1200,
      height: 630,
      fonts: [{ name: "Archivo", data: font, weight: 800 }],
      headers: { "Cache-Control": "public, max-age=3600" },
    },
  );
}
