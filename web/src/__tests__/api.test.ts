import { AxiosError, type AxiosResponse } from "axios";
import { afterEach, expect, it, vi } from "vitest";
import { clearAccessToken, getAccessToken, onSignedOut, setPerson } from "../app/utils/api/token";
import { api, ApiError, apiPost, patiently, statusOf } from "../app/utils/api/api";

const { adapter } = api.defaults;
afterEach(() => {
  api.defaults.adapter = adapter;
});

const answer = (response?: Partial<AxiosResponse>) => {
  api.defaults.adapter = (config) =>
    Promise.reject(
      new AxiosError("no", undefined, config, undefined, response as AxiosResponse | undefined),
    );
};

it("keeps what the API says when it refuses", async () => {
  answer({ status: 429, data: { error: "Too many events today" }, headers: {} });
  const error = await apiPost("/events", {}).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ status: 429, answer: { error: "Too many events today" } });
});

it("has no status when there was no answer", async () => {
  answer();
  const error = await apiPost("/events", {}).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(statusOf(error)).toBeUndefined();
});

it("asks again only when the API has too much to do", async () => {
  vi.useFakeTimers();
  const busy = new ApiError(503);
  const ask = vi.fn().mockRejectedValueOnce(busy).mockResolvedValue("done");
  const done = patiently(ask);
  await vi.runAllTimersAsync();
  expect(await done).toBe("done");
  vi.useRealTimers();
  await expect(patiently(() => Promise.reject(new ApiError(500)))).rejects.toThrow();
});

it("takes no token of someone else, who signed in in another tab", async () => {
  const onOver = vi.fn();
  onSignedOut(onOver);
  setPerson("amy");
  const body = { accessToken: "token", expiresAt: Date.now() + 300_000 };
  const answers = ["amy", "bob"].map((sub) => Response.json({ ...body, sub }));
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(answers.shift())),
  );
  expect(await getAccessToken()).toBe("token");
  clearAccessToken();
  expect(await getAccessToken()).toBeNull();
  expect(onOver).toHaveBeenCalledWith(true);
  vi.unstubAllGlobals();
});
