import type { Metadata } from "next";
import { notFound } from "next/navigation";

const LONGEST = 200;

/** What the API says to anyone about a course or club, or undefined when it does not answer. */
export async function fetchPublic<T>(path: string): Promise<T | undefined> {
  let response: Response;
  try {
    response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // The page itself says when the API is down.
    return undefined;
  }
  if (response.status === 404) notFound();
  return response.ok ? ((await response.json()) as T) : undefined;
}

type Preview = {
  title: string;
  about?: string | null;
  /** The address of its picture, and what that says. */
  picture: string;
  alt: string;
  /** Its own address, where that says more than the one that was shared. */
  url?: string;
  /** Only for people with the link, so not for those who search the web. */
  isPrivate?: boolean;
};

/** The title and the preview of a link that is shared: every one has a poster. */
export function previewOf({ title, about, picture, alt, url, isPrivate }: Preview): Metadata {
  const text = about?.replaceAll(/\s+/g, " ").trim();
  const description =
    text && text.length > LONGEST ? `${text.slice(0, LONGEST).replace(/\s\S*$/, "")}...` : text;
  const images = [{ url: picture, width: 1200, height: 630, alt }];
  return {
    metadataBase: new URL(process.env.APP_URL!),
    title,
    description,
    ...(isPrivate && { robots: { index: false } }),
    openGraph: {
      type: "website",
      siteName: "CMU Cal",
      title,
      description,
      images,
      ...(url && { url }),
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}
