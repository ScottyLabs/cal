/** The feed behind what people copy from Google Calendar: the "shareable link", the public URL or the address bar. Other links stay as they are. */
export function feedUrl(link: string): string {
  const text = link.trim();
  if (!URL.canParse(text)) return text;
  const { hostname, searchParams } = new URL(text);
  if (hostname !== "calendar.google.com") return text;
  const id = searchParams.get("src") ?? decodeId(searchParams.get("cid"));
  return id
    ? `https://calendar.google.com/calendar/ical/${encodeURIComponent(id)}/public/basic.ics`
    : text;
}

function decodeId(cid: string | null): string | null {
  if (!cid || cid.includes("@")) return cid;
  try {
    return atob(cid);
  } catch {
    return null;
  }
}
