import { assertProviderEnv, env } from "../../config/env.js";
import { createKlingApiToken } from "./auth.js";

type KlingRequestOptions = {
  method?: string;
  body?: Record<string, unknown>;
};

function buildUrl(path: string) {
  return `${env.klingBaseUrl.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function requestKling(path: string, options: KlingRequestOptions = {}) {
  assertProviderEnv("KLING_ACCESS_KEY", env.klingAccessKey);
  assertProviderEnv("KLING_SECRET_KEY", env.klingSecretKey);
  const apiToken = await createKlingApiToken();

  const response = await fetch(buildUrl(path), {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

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
