// @vitest-environment node
import { describe, expect, it } from "vitest";

import { failedUrl, returnUrl, safeReturnTo } from "~/server/auth/session";

const APP = new URL("https://cmucal.com");

describe("safeReturnTo", () => {
  it.each([
    ["/manager?tab=admins#top", "/manager?tab=admins#top"],
    ["/a/../b", "/b"],
  ])("keeps the local path %j", (raw, expected) => {
    expect(safeReturnTo(raw)).toBe(expected);
  });

  it.each([
    null,
    "manager",
    "https://evil.example/",
    "//evil.example",
    "/\\evil.example",
    // The URL parser strips tabs and newlines, which would turn these into "//evil.example". searchParams.get decodes %09 and %0A to exactly this.
    "/\t/evil.example",
    "/\r\n/evil.example",
    "/\u0000/evil.example",
  ])("rejects %j", (raw) => {
    expect(safeReturnTo(raw)).toBe("/");
  });
});

describe("returnUrl", () => {
  it("resolves a local path on the app origin", () => {
    expect(returnUrl("/manager?x=1", APP).href).toBe("https://cmucal.com/manager?x=1");
  });

  it("goes back to the page when it failed, and says why only until it works", () => {
    const failed = failedUrl("/events/5?day=2027-02-02", "expired", APP);
    expect(failed.href).toBe("https://cmucal.com/events/5?day=2027-02-02&login_error=expired");
    expect(returnUrl(failed.pathname + failed.search, APP).search).toBe("?day=2027-02-02");
  });

  it.each(["/\t/evil.example", "//evil.example"])("never leaves the app origin for %j", (raw) => {
    expect(returnUrl(raw, APP).origin).toBe(APP.origin);
  });
});
