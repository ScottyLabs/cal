import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { useRouter } from "next/navigation";
import { useAuth } from "~/context/AuthContext";
import OpenLink from "~/app/components/OpenLink";
import { useOpen } from "~/app/hooks/useOpen";
import { fromParam, isWidePath, type Open, pathOf, toParam } from "~/app/utils/open";

const ALL: Open[] = [
  { kind: "course", number: "15-122" },
  { kind: "course", number: "15-122", event: 7, day: "2027-02-02" },
  { kind: "club", id: 12 },
  { kind: "manage", id: 12 },
  { kind: "event", id: 5 },
  { kind: "event", id: 5, day: "2027-02-02" },
  { kind: "event", id: 5, day: "2027-02-02", key: "1f0c" },
  { kind: "own", id: -3 },
  { kind: "free", day: "2027-02-02", start: 630, end: 720 },
  { kind: "draft" },
];

test("what is open survives being written in the address", () => {
  expect(ALL.map((open) => fromParam(toParam(open)))).toEqual(ALL);
  for (const wrong of ["", "15122", "event-", "club-x", "free-today.1.2", null]) {
    expect(fromParam(wrong)).toBeNull();
  }
});

test("only courses, clubs and events have a page, which is wide", () => {
  const paths = ALL.map(pathOf).filter((path) => path !== undefined);
  expect(paths).toHaveLength(6);
  expect(paths.every((path) => isWidePath(path.split("?")[0]!))).toBe(true);
  expect(["/", "/courses", "/clubs", "/events"].some(isWidePath)).toBe(false);
});

test("opening keeps the rest of the address, and closing goes back over all that was opened", async () => {
  window.history.replaceState(null, "", "/clubs?q=game");
  const { result } = renderHook(useOpen);

  act(() => result.current.show({ kind: "club", id: 12 }));
  expect(window.location.search).toBe("?q=game&open=club-12");
  act(() => result.current.show({ kind: "event", id: 5 }));
  expect(result.current.open).toEqual({ kind: "event", id: 5 });

  const wentBack = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
  await act(async () => {
    result.current.close();
    await wentBack;
  });
  expect(window.location.search).toBe("?q=game");
  expect(result.current.open).toBeNull();
});

test("closing after a shared link closes, whatever was opened after it", () => {
  window.history.replaceState(null, "", "/?open=club-12");
  const { result } = renderHook(useOpen);
  act(() => result.current.show({ kind: "event", id: 5 }));
  act(() => result.current.show({ kind: "event", id: 6 }));
  act(() => result.current.close());
  expect(result.current.open).toBeNull();
  expect(window.location.search).toBe("");
});

test("opening goes to the page of its own for someone who is not signed in", () => {
  window.history.replaceState(null, "", "/clubs");
  const auth = useAuth();
  auth.isSignedIn = false;
  const { result } = renderHook(useOpen);
  act(() => result.current.show({ kind: "club", id: 12 }));
  expect(useRouter().push).toHaveBeenCalledWith("/clubs/12");
  expect(window.location.search).toBe("");
  auth.isSignedIn = true;
});

test("closing what a shared link opened stays on the page", () => {
  window.history.replaceState(null, "", "/?open=club-12");
  const { result } = renderHook(useOpen);
  act(() => result.current.close());
  expect(window.location.href).toMatch(/\/$/);
  expect(result.current.open).toBeNull();
});

test("a link opens beside the page, and with cmd in a tab of its own", () => {
  render(<OpenLink to={{ kind: "club", id: 12 }}>Board Games</OpenLink>);
  const link = screen.getByRole("link", { name: "Board Games" });
  expect(link).toHaveAttribute("href", "/clubs/12");

  expect(fireEvent.click(link, { metaKey: true })).toBe(true);
  expect(window.location.search).toBe("");
  expect(fireEvent.click(link)).toBe(false);
  expect(window.location.search).toBe("?open=club-12");
});

test("managing opens beside the page of a club, which takes all the room without it", () => {
  window.history.replaceState(null, "", "/clubs/12");
  const { result } = renderHook(useOpen);
  expect(result.current.isWide).toBe(true);
  act(() => result.current.show({ kind: "manage", id: 12 }));
  expect(window.location.search).toBe("?open=manage-12");
  expect(result.current.isWide).toBe(false);
});
