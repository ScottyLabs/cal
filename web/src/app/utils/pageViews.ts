/** An address without what says who looks at what: the link of a plan, the key of an event that is not listed, and what is open beside the page. */
const pageOnly = (address: string) =>
  address
    .replace(/[?#].*$/, "")
    .replace(/\/events\/find\/[^/]+/, "/events/find/*")
    .replace(/\/events\/\d+-[^/]+/, "/events/*");

/** What reads pages by itself. PostHog leaves these out too. */
const ROBOT =
  /bot[/;.-]|crawl|spider|slurp|headless|lighthouse|prerender|preview|facebookexternal/i;

/** PostHog knows by its first digits when a visit began. */
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const all = Date.now().toString(16).padStart(12, "0") + hex.slice(12);
  return all.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

/** Until the page is loaded again, so nobody is recognized the next time. */
let visit: string | undefined;

/** Tells PostHog that someone looks at the page with this path. Not its title, which can be that of an event that is not listed. */
export async function countPageView(pathname: string, key: string, host: string) {
  const { userAgent, webdriver } = navigator;
  if (webdriver || ROBOT.test(userAgent)) return;
  visit ??= newId();
  const { origin, host: ours } = window.location;
  const referrer = pageOnly(document.referrer);
  const view = {
    uuid: newId(),
    event: "$pageview",
    timestamp: new Date().toISOString(),
    properties: {
      token: key,
      distinct_id: visit,
      $session_id: visit,
      $window_id: visit,
      $process_person_profile: false,
      $lib: "web",
      $current_url: origin + pageOnly(pathname),
      $host: ours,
      $pathname: pageOnly(pathname),
      $referrer: referrer || "$direct",
      $referring_domain: referrer ? new URL(referrer).host : "$direct",
      $device_type: userAgent.includes("Mobi") ? "Mobile" : "Desktop",
      $raw_user_agent: userAgent,
    },
  };
  await fetch(`${host}/e/?ip=0`, {
    method: "POST",
    body: JSON.stringify({ api_key: key, batch: [view] }),
    // Also when they leave at once.
    keepalive: true,
  });
}
