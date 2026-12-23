// HTTP client for the AI Governance Platform (NestJS) API.
import i18n from "@/src/i18n";

import { session } from "./session";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown,
    public url?: string,
  ) {
    super(message);
    this.name = "ApiError";
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

const REQUEST_TIMEOUT_MS = 20_000;
const API_VERSION_PREFIX = "/api/v1";

const tr = (key: string, options?: Record<string, unknown>) =>
  i18n.t(key, { defaultValue: key, ...options });

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

function stripTrailingApiVersion(base: string): string {
  return base.replace(/\/api(?:\/v\d+)?$/i, "");
}

function resolveUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;

  const base = normalizeBaseUrl(session.getApiUrl());
  const origin = stripTrailingApiVersion(base);
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  // Root probes stay at the origin root rather than under /api/v1.
  if (normalizedPath === "/health") {
    return `${origin}/health`;
  }

  // Already versioned paths use the origin directly to prevent /api/v1/api/v1 duplication.
  if (/^\/api\/v\d+(\/|$)/i.test(normalizedPath)) {
    return `${origin}${normalizedPath}`;
  }

  // Unversioned /api paths also anchor to the origin.
  if (/^\/api(\/|$)/i.test(normalizedPath)) {
    return `${origin}${normalizedPath}`;
  }

  // Default: always route API paths through /api/v1 even when EXPO_PUBLIC_API_URL is the root domain.
  return `${origin}${API_VERSION_PREFIX}${normalizedPath}`;
}

function messageFrom(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const data = body as { message?: string | string[]; error?: string };
    if (Array.isArray(data.message)) {
      const joined = data.message.filter(Boolean).join(", ");
      if (joined) return joined;
    }
    if (typeof data.message === "string" && data.message.trim()) {
      return data.message;
    }
    if (typeof data.error === "string" && data.error.trim()) {
      return data.error;
    }
  }
  return fallback;
}

async function send(
  method: Method,
  path: string,
  body?: unknown,
  auth = true,
): Promise<Response> {
  const url = resolveUrl(path);
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = session.getToken();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isForm) {
    headers["Content-Type"] = "application/json";
  }

  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    : null;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      ...(controller ? { signal: controller.signal } : {}),
      ...(body !== undefined
        ? { body: isForm ? (body as FormData) : JSON.stringify(body) }
        : {}),
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    const isDev = typeof __DEV__ !== "undefined" && __DEV__;
    const detail =
      isDev && err instanceof Error && err.message ? ` (${err.message})` : "";

    throw new ApiError(
      0,
      isAbort
        ? tr("Request timed out while connecting to the server.") + detail
        : tr(
            "Unable to connect to the server. Check your network connection and API URL.",
          ) + detail,
      err,
      url,
    );
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }

  if (response.status === 401 && auth && token) {
    session.clear();
  }

  if (!response.ok) {
    const rawBody = await response.text().catch(() => "");
    let parsed: unknown = null;
    if (rawBody) {
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        parsed = rawBody;
      }
    }

    const fallback =
      response.statusText ||
      tr("Request failed with status {{status}}.", { status: response.status });

    throw new ApiError(
      response.status,
      messageFrom(parsed, fallback),
      parsed,
      url,
    );
  }

  return response;
}

/** Calls the API and parses the JSON response. Paths without `/api/` are placed under `/api/v1`. */
export async function http<T>(
  method: Method,
  path: string,
  body?: unknown,
  options: { auth?: boolean } = {},
): Promise<T> {
  const response = await send(method, path, body, options.auth ?? true);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

/** Calls the API and returns the raw bytes, for file downloads. */
export async function httpBytes(
  method: Method,
  path: string,
  body?: unknown,
): Promise<Uint8Array> {
  const response = await send(method, path, body);
  return new Uint8Array(await response.arrayBuffer());
}

const discoveredRoutes = new Map<string, string>();

/** Tries each candidate path until one is not a 404; the working path is remembered per cache key. */
export async function httpFirst<T>(
  cacheKey: string,
  candidates: string[],
  method: Method = "GET",
  body?: unknown,
): Promise<T> {
  const cached = discoveredRoutes.get(cacheKey);
  const ordered = cached
    ? [cached, ...candidates.filter((path) => path !== cached)]
    : candidates;
  let lastError: unknown = null;
  for (let index = 0; index < ordered.length; index += 1) {
    try {
      const data = await http<T>(method, ordered[index], body);
      discoveredRoutes.set(cacheKey, ordered[index]);
      return data;
    } catch (error) {
      lastError = error;
      if (
        error instanceof ApiError &&
        error.status === 404 &&
        index < ordered.length - 1
      ) {
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

/** Accepts either an array or a wrapper object ({ items | data | members | models }) and returns the array. */
export function asList<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["items", "data", "members", "models"]) {
      if (Array.isArray(record[key])) return record[key] as T[];
    }
  }
  return [];
}

export const errorMessage = (
  error: unknown,
  fallback = "Something went wrong.",
): string =>
  error instanceof Error && error.message ? error.message : tr(fallback);

export const enc = encodeURIComponent;
export const orgPath = (orgId: string) => `/organizations/${enc(orgId)}`;
