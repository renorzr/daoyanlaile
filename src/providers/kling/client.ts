import { assertProviderEnv, env } from "../../config/env.js";
import { createKlingApiToken } from "./auth.js";

type KlingRequestOptions = {
  method?: string;
  body?: Record<string, unknown>;
};

const KLING_FETCH_RETRIES = 2;

function formatFetchError(error: unknown) {
  if (!(error instanceof Error)) {
    return "Unknown fetch error";
  }

  const cause = error.cause;
  if (!cause || typeof cause !== "object") {
    return error.message;
  }

  const causeCode = "code" in cause && typeof cause.code === "string" ? cause.code : undefined;
  const causeMessage = "message" in cause && typeof cause.message === "string" ? cause.message : undefined;
  return [error.message, causeCode, causeMessage].filter(Boolean).join(" | ");
}

function isRetryableFetchError(error: unknown) {
  return error instanceof Error && error.message.includes("fetch failed");
}

function buildUrl(path: string) {
  return `${env.klingBaseUrl.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function requestKling(path: string, options: KlingRequestOptions = {}) {
  assertProviderEnv("KLING_ACCESS_KEY", env.klingAccessKey);
  assertProviderEnv("KLING_SECRET_KEY", env.klingSecretKey);
  const apiToken = await createKlingApiToken();

  let response: Response;
  let lastFetchError: unknown;
  for (let attempt = 0; attempt <= KLING_FETCH_RETRIES; attempt += 1) {
    try {
      response = await fetch(buildUrl(path), {
        method: options.method ?? "GET",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      break;
    } catch (error) {
      lastFetchError = error;
      if (!isRetryableFetchError(error) || attempt === KLING_FETCH_RETRIES) {
        throw new Error(`Kling request failed before response: ${formatFetchError(error)}`);
      }
    }
  }

  if (!response!) {
    throw new Error(`Kling request failed before response: ${formatFetchError(lastFetchError)}`);
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      (data && typeof data === "object" && "message" in data && typeof data.message === "string" && data.message) ||
      `Kling request failed: ${response.status}`;
    throw new Error(message);
  }

  return data;
}

export function pickNestedValue(source: unknown, paths: string[]) {
  for (const path of paths) {
    const segments = path.split(".");
    let current: unknown = source;

    for (const segment of segments) {
      if (!current || typeof current !== "object" || !(segment in current)) {
        current = undefined;
        break;
      }

      current = (current as Record<string, unknown>)[segment];
    }

    if (current !== undefined && current !== null) {
      return current;
    }
  }

  return undefined;
}
