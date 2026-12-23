import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import Welcome from "../app/components/Welcome";

let url = new URL("http://localhost/");

vi.unmock("~/context/AuthContext");
vi.mock("next/navigation", () => ({
  usePathname: () => url.pathname,
  useSearchParams: () => url.searchParams,
}));

it.each([
  ["/", "/"],
  ["/explore", "/explore"],
  ["/explore?q=chess&type=club", "/explore?q=chess&type=club"],
  ["/?login_error=expired", "/"],
  ["/explore?login_error=expired&q=chess", "/explore?q=chess"],
])("signing in from %s returns to %s", (opened, expected) => {
  url = new URL(opened, "http://localhost");
  render(<Welcome />);
  const href = screen.getByRole("link", { name: "Sign in with CMU" }).getAttribute("href")!;
  const signIn = new URL(href, url);
  expect(signIn.pathname).toBe("/api/auth/login");
  expect(signIn.searchParams.get("returnTo")).toBe(expected);
});
