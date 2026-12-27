import { AxiosError, type AxiosResponse } from "axios";
import { afterEach, expect, it, vi } from "vitest";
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
