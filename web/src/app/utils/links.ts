/** A link as someone types it, also without its "https://". Nothing when it is not one. */
export function linkOf(text: string) {
  const written = text.trim();
  if (/[\s<>"]/.test(written)) return undefined;
  try {
    const url = new URL(/^https?:/i.test(written) ? written : `https://${written}`);
    // With an @ it is an email address, or made to look like another site.
    return url.hostname.includes(".") && !url.username ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** "forms.gle" */
export function siteOf(link: string) {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "another site";
  }
}
