/** TartanConnect makes most logos in 100px, and has a larger one next to it. */
export const largeLogo = (logo: string) => logo.replace("/s2_", "/s3_");

/** Where TartanConnect sends the browser for every logo. */
export const LOGO_FILES = "https://static-prod-us-east-1.campusgroups.com";

/** The addresses to try for a logo, best first. Going to the file at once saves the way over TartanConnect, which no browser remembers. Should the files move, it still knows the way. */
export function logoSources(logo: string, isLarge: boolean) {
  const file = (url: string) =>
    url.replace(/^https:\/\/tartanconnect\.cmu\.edu(?=\/upload\/)/, LOGO_FILES);
  const urls = isLarge ? [largeLogo(logo), logo] : [logo];
  return urls.flatMap((url) => [file(url), url]);
}

/** The first letter of a club, in place of a logo. */
export const initialOf = (name: string) => name.replace(/^(CMU|The|Carnegie Mellon) /, "")[0] ?? "";
