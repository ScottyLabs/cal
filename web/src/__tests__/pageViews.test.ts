import { afterEach, expect, it, vi } from "vitest";
import { countPageView } from "../app/utils/pageViews";

afterEach(() => vi.unstubAllGlobals());

async function sent(pathname: string, userAgent = "Mozilla/5.0 (iPhone) Mobile/15E148") {
  const post = vi.fn(async (_url: string, _request: RequestInit) => new Response());
  vi.stubGlobal("fetch", post);
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  await countPageView(pathname, "phc_1", "https://v.example");
  const body = (post.mock.lastCall?.[1].body ?? '{"batch":[]}') as string;
  const { batch } = JSON.parse(body) as { batch: { properties: Record<string, string> }[] };
  return batch[0]?.properties;
}

it("a page view does not say what only people with a link know", async () => {
  vi.spyOn(document, "referrer", "get").mockReturnValue(
    "https://cmucal.com/events/47-5f0c?open=event-48-5f0d",
  );
  document.title = "Surprise party";
  const plan = await sent("/events/find/SECRET");
  expect(plan).toMatchObject({
    $current_url: `${window.location.origin}/events/find/*`,
    $pathname: "/events/find/*",
    $referrer: "https://cmucal.com/events/*",
    $referring_domain: "cmucal.com",
    $device_type: "Mobile",
  });
  const event = await sent("/events/47-5f0c/print");
  expect(event?.$pathname).toBe("/events/*/print");
  expect(JSON.stringify([plan, event])).not.toMatch(/SECRET|5f0|Surprise/);
  // One visit, as the times of PostHog need it.
  expect(event?.$session_id).toBe(plan?.$session_id);
  expect(event?.$session_id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});

it("robots are not counted", async () => {
  expect(await sent("/", "Mozilla/5.0 (compatible; Googlebot/2.1)")).toBeUndefined();
});
