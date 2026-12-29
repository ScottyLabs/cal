import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { changed, get, propose, retry } from "../app/data/store";
import { LIVE, useData } from "../app/data/useData";
import { inRuns } from "../app/data/weeks";

const load = vi.fn<() => Promise<string>>();
const minutes = (count: number) => act(() => vi.advanceTimersByTimeAsync(count * 60_000));
const settle = () => act(async () => {});

function Show({ id = "host/1" }) {
  const { data = "nothing", error } = useData(id, load, LIVE);
  return <p>{error ?? data}</p>;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  load.mockReset().mockResolvedValue("first");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("asks once for all who want it, and not again soon after", async () => {
  const { unmount } = render([<Show key="a" />, <Show key="b" />]);
  await settle();
  expect(screen.getAllByText("first")).toHaveLength(2);
  unmount();
  render(<Show />);
  expect(screen.getByText("first")).toBeInTheDocument();
  await settle();
  expect(await get("host/1", load, 60_000)).toBe("first");
  expect(load).toHaveBeenCalledOnce();
});

it("asks again while someone looks at it, and at once when they come back", async () => {
  let isSeen = true;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
    isSeen ? "visible" : "hidden",
  );
  render(<Show />);
  await minutes(21);
  expect(load).toHaveBeenCalledTimes(5);
  isSeen = false;
  await minutes(60);
  expect(load).toHaveBeenCalledTimes(5);
  isSeen = true;
  document.dispatchEvent(new Event("visibilitychange"));
  await settle();
  expect(load).toHaveBeenCalledTimes(6);
});

it("never shows an answer from before a change", async () => {
  let answer: (text: string) => void = () => undefined;
  load.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  render(<Show />);
  await settle();
  load.mockResolvedValue("after");
  void changed("host/");
  await settle();
  answer("before");
  await settle();
  expect(screen.getByText("after")).toBeInTheDocument();
});

it("shows changes over every answer until they are saved, and takes back only the one that fails", async () => {
  let server = "first";
  load.mockImplementation(() => Promise.resolve(server));
  render(<Show />);
  await settle();
  const add = (word: string, save: () => Promise<unknown>) =>
    propose<string>("host/", (text) => (text.includes(word) ? text : `${text} ${word}`), save);
  let fail: (reason: Error) => void = () => undefined;
  let refused: Promise<unknown> | undefined;
  await act(async () => {
    void add("saved", () => Promise.resolve((server = "first saved")));
    refused = add("refused", () => new Promise((_, reject) => (fail = reject))).catch(() => "no");
  });
  expect(screen.getByText("first saved refused")).toBeInTheDocument();
  // An answer from the API meanwhile knows nothing of the second.
  server = "news saved";
  await act(async () => void (await changed("host/")));
  expect(screen.getByText("news saved refused")).toBeInTheDocument();
  await act(async () => {
    fail(new Error("offline"));
    await refused;
  });
  expect(screen.getByText("news saved")).toBeInTheDocument();
});

it("keeps what is there when it cannot be asked for, and says so", async () => {
  render(<Show />);
  await settle();
  load.mockRejectedValue(new Error("offline"));
  let isThere: boolean | undefined;
  await act(async () => void (isThere = await changed("host/")));
  expect(isThere).toBe(false);
  expect(screen.getByText("first")).toBeInTheDocument();
  load.mockResolvedValue("second");
  window.dispatchEvent(new Event("online"));
  await settle();
  expect(screen.getByText("second")).toBeInTheDocument();
});

it("tries everything again that failed, and nothing else", async () => {
  load.mockRejectedValueOnce(new Error("503")).mockRejectedValueOnce(new Error("503"));
  render(["retry/1", "retry/2", "retry/3"].map((id) => <Show key={id} id={id} />));
  await settle();
  expect(screen.getAllByText("failed")).toHaveLength(2);
  act(retry);
  await settle();
  expect(screen.getAllByText("first")).toHaveLength(3);
  expect(load).toHaveBeenCalledTimes(5);
});

it("tells other tabs what changed, and hears it from them", async () => {
  let hear: (message: { data: string[] }) => void = () => undefined;
  const postMessage = vi.fn();
  vi.stubGlobal(
    "BroadcastChannel",
    class {
      postMessage = postMessage;
      close = () => undefined;
      addEventListener = (_: string, listener: typeof hear) => (hear = listener);
    },
  );
  render(<Show />);
  await settle();
  load.mockResolvedValue("second");
  hear({ data: ["host/"] });
  await settle();
  expect(screen.getByText("second")).toBeInTheDocument();
  expect(postMessage).not.toHaveBeenCalled();
  void changed("host/");
  expect(postMessage).toHaveBeenCalledWith(["host/"]);
});

it("asks for weeks together, up to six, and not for many that nobody wants", () => {
  const weeks = ["01-03", "01-10", "01-24", "01-31", "02-07", "02-14", "02-28", "03-28"];
  const keys = weeks.map((week) => `calendar/1//2027-${week}`);
  expect(inRuns([...keys].reverse())).toEqual([keys.slice(0, 5), keys.slice(5, 7), keys.slice(7)]);
});
