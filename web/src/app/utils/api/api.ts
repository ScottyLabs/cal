import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
  isAxiosError,
} from "axios";

import { clearAccessToken, endSession, getAccessToken } from "./token";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL;

// Reusable axios instance
export const api = axios.create({
  baseURL: API_BASE_URL,
  // After so long, the person hears that it did not work.
  timeout: 15_000,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

// --- Keycloak bearer token ------------------------------------------------------
// Every request to the CMUCal API carries `Authorization: Bearer <access token>`;
// the API derives the user from it and nothing else. Requests to any other origin never get the token.

type RetryableConfig = InternalAxiosRequestConfig & { _authRetried?: boolean };

function isApiUrl(url: string): boolean {
  if (!API_BASE_URL) return false;
  const base = API_BASE_URL.replace(/\/+$/u, "");
  return url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`);
}

function isApiRequest(config: InternalAxiosRequestConfig): boolean {
  const url = config.url ?? "";
  if (/^[a-z][a-z0-9+.-]*:/iu.test(url) || url.startsWith("//")) return isApiUrl(url);
  return isApiUrl(config.baseURL ?? "");
}

function withBearer(instance: AxiosInstance): void {
  instance.interceptors.request.use(async (config) => {
    if (isApiRequest(config) && !config.headers.has("Authorization")) {
      const token = await getAccessToken();
      if (token) config.headers.set("Authorization", `Bearer ${token}`);
    }
    return config;
  });

  instance.interceptors.response.use(undefined, async (error: AxiosError<{ error?: string }>) => {
    const config = error.config as RetryableConfig | undefined;
    const challenge = String(error.response?.headers?.["www-authenticate"] ?? "");
    // It was deleted on another device.
    if (error.response?.data?.error === "This account was deleted") {
      await endSession();
      throw error;
    }
    if (
      error.response?.status === 401 &&
      config &&
      isApiRequest(config) &&
      !config._authRetried &&
      /^bearer/iu.test(challenge)
    ) {
      // The token expired or was revoked between fetch and use: get a fresh one and retry once.
      config._authRetried = true;
      clearAccessToken();
      const token = await getAccessToken({ force: true });
      if (token) {
        config.headers.set("Authorization", `Bearer ${token}`);
        return instance.request(config);
      }
    }
    throw error;
  });
}

/** The API said no, or it could not be reached. Then there is no status. */
export class ApiError extends Error {
  constructor(
    readonly status?: number,
    readonly answer?: { error?: string },
    options?: ErrorOptions,
  ) {
    super(status ? `The API answered ${status}` : "No answer from the API", options);
  }
}

export const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : undefined);

/** Why the person has to wait, in words of the API, when they did something too often. */
export const tooOften = (error: unknown) =>
  error instanceof ApiError && error.status === 429 ? error.answer?.error : undefined;

/** What the API finds wrong with the link of a calendar, in words for people. Not all of its other answers are. */
export const linkProblem = (error: unknown) =>
  error instanceof ApiError && error.status === 400 ? error.answer?.error : undefined;

const PAUSES = [2000, 5000, 10_000];

/** Asks again when the API has too much to do right now. For what nobody pressed a button for. */
export async function patiently<T>(ask: () => Promise<T>): Promise<T> {
  for (const pause of PAUSES) {
    try {
      return await ask();
    } catch (error) {
      if (![429, 503].includes(statusOf(error) ?? 0)) throw error;
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
  return ask();
}

withBearer(api);
api.interceptors.response.use(undefined, (error: unknown) => {
  if (!isAxiosError<{ error?: string }>(error)) throw error;
  throw new ApiError(error.response?.status, error.response?.data, { cause: error });
});

/** For a picture on its way over the network of a phone, and for what the API itself has to wait: for Google, for other sites, or for an answer about a picture. */
export const LONG = { timeout: 120_000 };
/** For what the page can do without, but waits for so that nothing moves later. */
export const NOT_LONG = { timeout: 5000 };

export const apiGet = async <T>(path: string, config?: AxiosRequestConfig) =>
  (await api.get<T>(path, config)).data;

export const apiPost = async <T>(path: string, body: unknown, config?: AxiosRequestConfig) =>
  (await api.post<T>(path, body, config)).data;

export const apiPatch = async <T>(path: string, body: unknown) =>
  (await api.patch<T>(path, body)).data;

export const putJpeg = async (path: string, jpeg: Blob, params?: Record<string, string>) =>
  api.put(path, jpeg, { ...LONG, params, headers: { "Content-Type": "image/jpeg" } });

export async function apiDelete(path: string, body?: unknown, config?: AxiosRequestConfig) {
  await api.delete(path, { ...config, data: body });
}
