import { AxiosError, type AxiosResponse } from "axios";
import { afterEach, expect, it } from "vitest";
import { api, ApiError, apiPost, statusOf } from "../app/utils/api/api";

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
