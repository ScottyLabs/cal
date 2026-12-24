import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { largeLogo } from "./logo";

const LONGEST = 200;

/** What the API says to anyone about a course or club, or undefined when it does not answer. */
export async function fetchPublic<T>(path: string): Promise<T | undefined> {
  let response: Response;
  try {
    response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // The page itself says when the API is down.
    return undefined;
  }
  if (response.status === 404) notFound();
  return response.ok ? ((await response.json()) as T) : undefined;
}

/** The title and the preview of a link that is shared. */
export function previewOf(title: string, about?: string | null, logo?: string | null): Metadata {
  const text = about?.replaceAll(/\s+/g, " ").trim();
  const description =
    text && text.length > LONGEST ? `${text.slice(0, LONGEST).replace(/\s\S*$/, "")}...` : text;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      siteName: "CMU Cal",
      ...(logo && { images: [largeLogo(logo)] }),
    },
  };
}
