import { expect, it } from "vitest";
import { withoutSecrets } from "../app/utils/pageViews";

it("a page view does not say what only people with a link know", () => {
  const sent = withoutSecrets({
    title: "Surprise party",
    $current_url: "https://cmucal.com/events/find/SECRET?x=1",
    $pathname: "/events/47-5f0c/print",
    $referrer: "https://cmucal.com/?open=event-47-5f0c.2027-01-20",
    $browser: "Chrome",
  });
  expect(sent).toEqual({
    $current_url: "https://cmucal.com/events/find/*",
    $pathname: "/events/*/print",
    $referrer: "https://cmucal.com/",
    $browser: "Chrome",
  });
});
