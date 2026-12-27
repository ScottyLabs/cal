import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactElement } from "react";
import { ImageResponse } from "next/og";

/** What chats show with a link. */
export const LINK = { width: 1200, height: 630 };

/** The same picture for everyone who has the link, for so many seconds. */
export const shared = (seconds: number) => `public, max-age=${seconds}`;
/** Only for whoever asks with the link, and not kept on the way. */
export const PRIVATE = "private, no-store";

type Options = { width?: number; height?: number; cache: string };

/** A picture in the type of the app. next/og knows neither the widths of a font nor text in a drawing. */
export async function pictureOf(drawing: ReactElement, { cache, ...size }: Options) {
  const font = await readFile(join(process.cwd(), "src/app/fonts/Archivo-Poster.ttf"));
  return new ImageResponse(drawing, {
    ...LINK,
    ...size,
    fonts: [{ name: "Archivo", data: font, weight: 800 }],
    headers: { "Cache-Control": cache },
  });
}

const TYPES: [string, string][] = [
  ["ffd8ff", "jpeg"],
  ["89504e47", "png"],
  ["47494638", "gif"],
];

/** How long a server can take to send one, in milliseconds, and how many of them stay. */
const LONGEST = 10_000;
const MOST = 100;
const LARGEST = 3_000_000;
const kept = new Map<string, Promise<string | undefined>>();

async function load(url: string) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(LONGEST) });
    if (!response.ok || Number(response.headers.get("content-length")) > LARGEST) return undefined;
    const bytes = Buffer.from(await response.arrayBuffer());
    const start = bytes.subarray(0, 4).toString("hex");
    const type = TYPES.find(([magic]) => start.startsWith(magic))?.[1];
    return type && `data:image/${type};base64,${bytes.toString("base64")}`;
  } catch (error) {
    console.error("Failed to load a picture for a link", error);
    return undefined;
  }
}

/** A picture from somewhere else, to draw in one of ours. The logos of TartanConnect can take seconds, which no chat waits for: the page of a link asks for its picture already, and what comes too late is there for the next one. */
export function pictureFrom(url: string) {
  const known = kept.get(url);
  if (known) return known;
  const loading = load(url);
  kept.set(url, loading);
  if (kept.size > MOST) kept.delete(kept.keys().next().value!);
  void loading.then((picture) => !picture && kept.delete(url));
  return loading;
}

/** What is there within so many milliseconds. */
export const soon = <T,>(loading: Promise<T>, patience: number) =>
  Promise.race([
    loading,
    new Promise<undefined>((resolve) => setTimeout(resolve, patience, undefined)),
  ]);

/** For a link that leads nowhere, or when the API does not say soon where. */
export const noPicture = () =>
  new Response("Not found", { status: 404, headers: { "Cache-Control": PRIVATE } });
