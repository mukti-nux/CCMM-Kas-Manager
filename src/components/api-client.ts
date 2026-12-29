export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorPayload;
}

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface ApiFetchOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  idempotencyKey?: string;
  cacheTtlMs?: number;
}

const REFERENCE_CACHE_TTL_MS = 30_000;
const REFERENCE_ENDPOINT_RE =
  /^\/api\/v1\/organizations\/[^/]+\/(accounts|categories|events)(\?.*)?$/;
const ORG_PREFIX_RE = /^(\/api\/v1\/organizations\/[^/]+\/)/;

interface CacheEntry {
  data: unknown;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry>();
const inFlightGets = new Map<string, Promise<unknown>>();
let cacheEpoch = 0;

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  if (typeof DOMException !== "undefined" && err instanceof DOMException && err.name === "AbortError") {
    return true;
  }
  return (err as { name?: unknown }).name === "AbortError";
}

export function invalidateApiCache(prefix?: string): void {
  cacheEpoch += 1;
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}

function resolveCacheTtlMs(path: string, explicitTtlMs: number | undefined): number {
  if (explicitTtlMs !== undefined) {
    return Math.max(0, explicitTtlMs);
  }
  return REFERENCE_ENDPOINT_RE.test(path) ? REFERENCE_CACHE_TTL_MS : 0;
}

async function executeFetch<T>(
  path: string,
  method: string,
  rest: Omit<ApiFetchOptions, "body" | "idempotencyKey" | "headers" | "cacheTtlMs">,
  headers: Headers,
  body: unknown
): Promise<T> {
  const response = await fetch(path, {
    ...rest,
    method,
    headers,
    credentials: "include",
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    if (!response.ok) {
      throw new ApiClientError(
        "INTERNAL_ERROR",
        `Permintaan gagal (HTTP ${response.status}).`,
        response.status
      );
    }
    return undefined as T;
  }

  const payload = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;

  if (!response.ok || !payload.success) {
    const err =
      "error" in payload && payload.error
        ? payload.error
        : { code: "INTERNAL_ERROR", message: "Terjadi kesalahan pada server." };
    throw new ApiClientError(err.code, err.message, response.status, err.details);
  }

  return payload.data;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { body, idempotencyKey, cacheTtlMs, headers: customHeaders, ...rest } = options;
  const method = (rest.method ?? "GET").toUpperCase();
  const isGet = method === "GET";

  const headers = new Headers(customHeaders);
  if (body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (idempotencyKey) {
    headers.set("Idempotency-Key", idempotencyKey);
  }

  if (isGet) {
    const ttlMs = resolveCacheTtlMs(path, cacheTtlMs);

    if (ttlMs > 0) {
      const cached = responseCache.get(path);
      if (cached) {
        if (Date.now() < cached.expiresAt) {
          return cached.data as T;
        }
        responseCache.delete(path);
      }
    }

    if (!rest.signal) {
      const existing = inFlightGets.get(path);
      if (existing) {
        return existing as Promise<T>;
      }
    }

    const requestEpoch = cacheEpoch;
    const promise = executeFetch<T>(path, method, rest, headers, body).then((data) => {
      if (ttlMs > 0 && requestEpoch === cacheEpoch) {
        responseCache.set(path, { data, expiresAt: Date.now() + ttlMs });
      }
      return data;
    });

    if (!rest.signal) {
      inFlightGets.set(path, promise);
      promise.finally(() => {
        if (inFlightGets.get(path) === promise) {
          inFlightGets.delete(path);
        }
      });
    }

    return promise;
  }

  const data = await executeFetch<T>(path, method, rest, headers, body);

  const orgMatch = path.match(ORG_PREFIX_RE);
  if (orgMatch) {
    invalidateApiCache(orgMatch[1]);
  } else if (path === "/api/v1/auth/logout") {
    invalidateApiCache();
  }

  return data;
}

export async function downloadCsv(path: string, fallbackFilename: string): Promise<void> {
  const response = await fetch(path, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  if (!response.ok) {
    let message = "Gagal mengekspor CSV.";
    try {
      const json = (await response.json()) as ApiErrorResponse;
      if (json?.error?.message) {
        message = json.error.message;
      }
    } catch {
      // keep fallback message
    }
    throw new ApiClientError("INTERNAL_ERROR", message, response.status);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] ?? fallbackFilename;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function generateIdempotencyKey(prefix = "tx"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatDateId(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  if (withTime) {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }

  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatShortId(id: string | null | undefined): string {
  if (!id) return "-";
  return id.length > 8 ? id.slice(0, 8).toUpperCase() : id.toUpperCase();
}
